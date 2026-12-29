/**
 * 页面内增量检索索引。
 *
 * 卡片按批到达，每次全量重建会让主线程产生长任务。这里把索引放在 React
 * 之外，按内容哈希比较新增、变化和删除的卡片，用时间片逐批建立画像，
 * 并在每批完成后提升版本通知页面。索引只保存在内存，不写盘、不联网。
 */

import type { MnCard } from '../types'
import { cardText, conceptWords } from './conceptWords'
import { cardHash } from './cardHash'
import {
  EMPTY_RELEVANCE_INDEX,
  type CardProfile,
  type RelevanceField,
  type RelevanceIndex,
} from './relevance'
import { cardContentOf } from './relevancePassage'
import {
  addRelationProfile,
  contentGramsOf,
  createRelationIndex,
  removeRelationProfile,
  type RelationIndex,
} from './relations'
import { termCounts } from './tokenize'

/** 单次连续建索引的时间上限。 */
const SLICE_MS = 4
/** 版本通知的最小间隔。 */
const NOTIFY_INTERVAL = 200

const FIELDS = Object.keys({
  title: 3.2,
  content: 3,
  tags: 2.4,
  document: 1.6,
  comments: 0.85,
}) as RelevanceField[]

interface PendingCard {
  card: MnCard
  hash: string
}

export interface RelevanceStoreSnapshot {
  /** 当前学习集标识。 */
  topicId: string | null
  /** 索引版本，每次增量更新后递增。 */
  version: number
  /** 是否还有卡片等待建立画像。 */
  pending: boolean
  /** 检索索引。 */
  index: RelevanceIndex
  /** 卡片关联索引。 */
  relations: RelationIndex
  /** 检索词到卡片标识的反向表。 */
  postings: Map<string, Set<string>>
}

function makeProfile(card: MnCard): CardProfile {
  const fields: Record<RelevanceField, Map<string, number>> = {
    title: termCounts(card.title),
    content: termCounts(cardContentOf(card)),
    tags: termCounts(card.tags.join(' ')),
    document: termCounts(card.documentTitle ?? ''),
    comments: termCounts(card.comments.map((comment) => comment.text).join(' ')),
  }
  const fieldLengths: Record<RelevanceField, number> = {
    title: 0,
    content: 0,
    tags: 0,
    document: 0,
    comments: 0,
  }
  const terms = new Set<string>()
  let total = 0
  for (const field of FIELDS) {
    let length = 0
    for (const [term, count] of fields[field]) {
      length += count
      terms.add(term)
    }
    fieldLengths[field] = length
    total += length
  }
  return { id: card.id, card, fields, terms, fieldLengths, total }
}

let topicId: string | null = null
let version = 0
let profiles = new Map<string, CardProfile>()
let hashes = new Map<string, string>()
let postings = new Map<string, Set<string>>()
let relations = createRelationIndex()
/** 等待建画像的卡片，按插入顺序推进。 */
let queue = new Map<string, PendingCard>()
let flushTimer: number | null = null
let notifyTimer: number | null = null
let lastNotifyAt = 0
let snapshot: RelevanceStoreSnapshot = {
  topicId: null,
  version: 0,
  pending: false,
  index: EMPTY_RELEVANCE_INDEX,
  relations,
  postings,
}
const listeners = new Set<() => void>()

function commit(): void {
  const docCount = Math.max(profiles.size, 1)
  const avgFieldLengths: Record<RelevanceField, number> = {
    title: 0,
    content: 0,
    tags: 0,
    document: 0,
    comments: 0,
  }
  const fieldDocCount: Record<RelevanceField, number> = {
    title: 0,
    content: 0,
    tags: 0,
    document: 0,
    comments: 0,
  }
  const documentFrequency = new Map<string, number>()
  const nextPostings = new Map<string, Set<string>>()

  for (const profile of profiles.values()) {
    for (const field of FIELDS) {
      avgFieldLengths[field] += profile.fieldLengths[field]
      if (profile.fieldLengths[field] > 0) fieldDocCount[field] += 1
    }
    const unique = new Set<string>()
    for (const field of FIELDS) {
      for (const term of profile.fields[field].keys()) unique.add(term)
    }
    for (const term of unique) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1)
      let ids = nextPostings.get(term)
      if (!ids) {
        ids = new Set()
        nextPostings.set(term, ids)
      }
      ids.add(profile.id)
    }
  }
  for (const field of FIELDS) {
    avgFieldLengths[field] /= Math.max(fieldDocCount[field], 1)
  }

  const idf = new Map<string, number>()
  for (const [term, frequency] of documentFrequency) {
    idf.set(term, Math.log(1 + (docCount - frequency + 0.5) / (frequency + 0.5)))
  }

  version += 1
  postings = nextPostings
  snapshot = {
    topicId,
    version,
    pending: queue.size > 0,
    index: { profiles, idf, avgFieldLengths, docCount },
    relations,
    postings,
  }
}

function notify(): void {
  if (notifyTimer !== null) {
    clearTimeout(notifyTimer)
    notifyTimer = null
  }
  lastNotifyAt = Date.now()
  for (const listener of listeners) listener()
}

function notifyThrottled(): void {
  if (Date.now() - lastNotifyAt >= NOTIFY_INTERVAL) {
    notify()
    return
  }
  if (notifyTimer !== null) return
  notifyTimer = setTimeout(() => {
    notifyTimer = null
    notify()
  }, NOTIFY_INTERVAL - (Date.now() - lastNotifyAt))
}

function removeProfile(id: string): void {
  const profile = profiles.get(id)
  if (!profile) return
  profiles.delete(id)
  hashes.delete(id)
  removeRelationProfile(relations, profile.card)
}

function flush(): void {
  flushTimer = null
  const started = performance.now()
  for (const [id, entry] of queue) {
    if (performance.now() - started >= SLICE_MS) break
    queue.delete(id)
    const profile = makeProfile(entry.card)
    profiles.set(id, profile)
    hashes.set(id, entry.hash)
    relations.cardById.set(id, entry.card)
    addRelationProfile(relations, entry.card, contentGramsOf(entry.card))
  }
  commit()
  notifyThrottled()
  if (queue.size > 0) scheduleFlush()
}

function scheduleFlush(): void {
  if (flushTimer !== null) return
  flushTimer = setTimeout(flush, 0)
}

function enqueue(card: MnCard, hash: string): void {
  const existing = queue.get(card.id)
  if (existing) {
    existing.card = card
    existing.hash = hash
    return
  }
  queue.set(card.id, { card, hash })
}

function reset(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (notifyTimer !== null) {
    clearTimeout(notifyTimer)
    notifyTimer = null
  }
  profiles = new Map()
  hashes = new Map()
  postings = new Map()
  relations = createRelationIndex()
  queue = new Map()
}

/** 用最新卡片快照同步增量索引。 */
export function syncRelevanceCards(nextTopicId: string | null, cards: MnCard[]): void {
  if (nextTopicId !== topicId) {
    reset()
    topicId = nextTopicId
    if (topicId === null) {
      commit()
      notify()
      return
    }
    for (const card of cards) enqueue(card, cardHash(card))
    commit()
    scheduleFlush()
    return
  }

  const wanted = new Map<string, MnCard>()
  for (const card of cards) wanted.set(card.id, card)

  let changed = false
  for (const id of [...profiles.keys(), ...queue.keys()]) {
    const card = wanted.get(id)
    if (!card) {
      if (profiles.has(id)) {
        removeProfile(id)
        changed = true
      }
      queue.delete(id)
    }
  }

  for (const card of cards) {
    const hash = cardHash(card)
    if (profiles.has(card.id)) {
      if (hashes.get(card.id) === hash) {
        // 纯元信息变化时保留画像，只更新卡片引用。
        if (profiles.get(card.id)?.card !== card) {
          const profile = profiles.get(card.id)
          if (profile) profile.card = card
          relations.cardById.set(card.id, card)
        }
        continue
      }
      removeProfile(card.id)
      changed = true
    }
    enqueue(card, hash)
  }

  if (changed) {
    commit()
    notifyThrottled()
  }
  if (queue.size > 0) scheduleFlush()
}

/** 当前索引快照，引用稳定，供 useSyncExternalStore 使用。 */
export function getRelevanceSnapshot(): RelevanceStoreSnapshot {
  return snapshot
}

/** 订阅索引版本变化。 */
export function subscribeRelevance(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 取与查询词有交集的候选卡片标识。 */
export function candidateIdsForTerms(
  state: RelevanceStoreSnapshot,
  terms: Iterable<string>,
): Set<string> {
  const matched = new Set<string>()
  for (const term of terms) {
    const ids = state.postings.get(term)
    if (!ids) continue
    for (const id of ids) matched.add(id)
  }
  return matched
}

/** 按内容哈希缓存卡片概念词，供资料库候选判断复用。 */
const conceptCache = new WeakMap<MnCard, Set<string>>()

export function conceptWordsOf(card: MnCard): Set<string> {
  const cached = conceptCache.get(card)
  if (cached) return cached
  const words = new Set(conceptWords(cardText(card)))
  conceptCache.set(card, words)
  return words
}
