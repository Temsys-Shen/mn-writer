/**
 * 学习集卡片的外部存储。
 *
 * 卡片按批次到达，整表重建的代价与卡片数成正比。
 * 这里把批次合并成最多每 200 毫秒一次的提交，
 * 页面通过 useSyncExternalStore 读取引用稳定的快照。
 *
 * 三级缓存：L1 卡片详情、L2 学习集骨架、L3 持久化快照。
 */

import { readStoredValue, STORAGE_KEYS, writeStoredValue } from '../lib/storage'
import type { CardStoreSnapshot, MnCard } from '../types'

/** L1 详情缓存的条目上限。 */
const DETAIL_LIMIT = 2000
/** L2 骨架缓存的学习集数量上限。 */
const TOPIC_LIMIT = 3
/** 批次合并的间隔。 */
const COMMIT_INTERVAL = 200
/** L3 快照里最多保存的卡片数。 */
const SNAPSHOT_LIMIT = 1500
/** L3 快照里预览文字的长度上限。 */
const PREVIEW_LIMIT = 64

interface PersistedSnapshot {
  topicId?: string
  at?: number
  cards?: Array<{ id?: string; title?: string; preview?: string }>
}

/** L1：按卡片标识索引的详情。 */
const detail = new Map<string, MnCard>()
/** L2：按学习集标识索引的骨架。 */
const topics = new Map<string, MnCard[]>()

let topicId: string | null = null
let order: MnCard[] = []
let cards: MnCard[] = []
let loading = false
let complete = false
let timer: number | null = null
let snapshot: CardStoreSnapshot = { topicId: null, cards: [], loading: false, complete: false }
const listeners = new Set<() => void>()
/** 已经写进持久化快照的骨架特征，避免重复写盘。 */
let persistedSignature = ''
/** 当前的顺序来自持久化快照，还没有被真实的脑图确认。 */
let hydrated = false
/** 已经读到详情的卡片数量。 */
let detailCount = 0

/** 记入一项详情，条目数超限时淘汰最久未用的一项。 */
function rememberDetail(card: MnCard): void {
  if (!detail.has(card.id)) detailCount += 1
  detail.delete(card.id)
  detail.set(card.id, card)
  while (detail.size > DETAIL_LIMIT) {
    const oldest = detail.keys().next().value
    if (oldest === undefined) break
    detail.delete(oldest)
    detailCount -= 1
  }
}

/** 记入一个学习集的骨架，学习集数量超限时淘汰最久未用的一个。 */
function rememberTopic(id: string, skeletons: MnCard[]): void {
  topics.delete(id)
  topics.set(id, skeletons)
  while (topics.size > TOPIC_LIMIT) {
    const oldest = topics.keys().next().value
    if (oldest === undefined) break
    topics.delete(oldest)
  }
}

/** 重新拼出对外的卡片数组并通知订阅者。 */
function commit(): void {
  timer = null
  const next = order.map((skeleton) => detail.get(skeleton.id) ?? skeleton)
  const sameList =
    next.length === cards.length && next.every((card, index) => card === cards[index])
  if (sameList) {
    if (
      loading === snapshot.loading &&
      complete === snapshot.complete &&
      topicId === snapshot.topicId
    ) {
      return
    }
  }
  cards = sameList ? cards : next
  snapshot = { topicId, cards, loading, complete }
  for (const listener of listeners) listener()
}

/** 合并提交。立即提交用于学习集切换这类必须立刻反映的变化。 */
function schedule(immediate = false): void {
  if (timer !== null) {
    if (!immediate) return
    window.clearTimeout(timer)
    timer = null
  }
  if (immediate) {
    commit()
    return
  }
  timer = window.setTimeout(commit, COMMIT_INTERVAL)
}

/** 把当前骨架写进持久化快照，下次启动时可以直接渲染。 */
function persist(): void {
  if (!topicId) return
  const signature = `${topicId}:${order.length}:${order[0]?.id ?? ''}:${order[order.length - 1]?.id ?? ''}`
  if (signature === persistedSignature) return
  persistedSignature = signature
  const payload: PersistedSnapshot = {
    topicId,
    at: Date.now(),
    cards: order.slice(0, SNAPSHOT_LIMIT).map((card) => ({
      id: card.id,
      title: card.title,
      preview: (card.preview ?? '').slice(0, PREVIEW_LIMIT),
    })),
  }
  try {
    writeStoredValue(STORAGE_KEYS.cards, JSON.stringify(payload))
  } catch {
    // 快照写不进去不影响读取，下次启动照常联网读取。
  }
}

/** 用持久化快照填出骨架，让面板打开时立刻有内容可看。 */
function hydrate(): void {
  const raw = readStoredValue(STORAGE_KEYS.cards)
  if (!raw) return
  try {
    const parsed = JSON.parse(raw) as PersistedSnapshot
    const list = (parsed.cards ?? [])
      .filter((item): item is { id: string; title?: string; preview?: string } => Boolean(item?.id))
      .map((item) => ({
        id: item.id,
        pending: true,
        title: item.title ?? '',
        preview: item.preview ?? '',
        excerpt: item.preview ?? '',
        comments: [],
        tags: [],
        kind: 'note' as const,
      }))
    if (list.length === 0) return
    topicId = parsed.topicId ?? null
    order = list
    persistedSignature = `${topicId}:${list.length}:${list[0]?.id ?? ''}:${list[list.length - 1]?.id ?? ''}`
    hydrated = true
    loading = true
    complete = false
    snapshot = { topicId, cards: list, loading, complete }
  } catch {
    // 损坏的快照按没有快照处理。
  }
}

hydrate()

/** 当前的卡片快照。引用稳定，页面可以直接用它做记忆化依赖。 */
export function getCardSnapshot(): CardStoreSnapshot {
  return snapshot
}

/** 订阅卡片快照的变化。 */
export function subscribeCards(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 读取一张卡片的当前内容：详情优先，没有详情时给骨架。 */
export function readCard(id: string): MnCard | null {
  if (!id) return null
  const cached = detail.get(id)
  if (cached) return cached
  return order.find((card) => card.id === id) ?? null
}

/** 这张卡片的详情是否已经就绪。 */
export function hasCardDetail(id: string): boolean {
  return detail.has(id)
}

/** 已经读到详情的卡片数量。 */
export function getCardDetailCount(): number {
  return detailCount
}

/**
 * 切换到另一个学习集。
 *
 * 同一个学习集再次打开时沿用缓存的骨架，
 * 骨架尚未拿到时先沿用现有内容，等骨架到达再替换。
 */
export function beginCardTopic(id: string, skeletons: MnCard[]): void {
  const sameTopic = id === topicId
  topicId = id
  if (!sameTopic) {
    // 旧学习集的详情留在 L1 里按上限淘汰，不主动清空，
    // 切回去时能直接命中。
    complete = false
  }
  loading = true
  if (skeletons.length > 0) {
    order = skeletons
    rememberTopic(id, skeletons)
    persist()
    hydrated = false
  } else if (!sameTopic && !hydrated) {
    // 换学习集时立刻清空旧卡片。启动时那份持久化快照先留着，
    // 等真实脑图读回来再替换，列表因此不会闪一下空白。
    order = []
  }
  schedule(true)
}

/** 真实的脑图读回来了，骨架按它替换。 */
export function commitCardTopic(id: string, skeletons: MnCard[]): void {
  topicId = id
  hydrated = false
  loading = true
  complete = false
  order = skeletons
  rememberTopic(id, skeletons)
  persist()
  schedule(true)
}

/** 记入一批详情。 */
export function mergeCardDetails(list: MnCard[]): void {
  if (list.length === 0) return
  for (const card of list) {
    // 详情已经到手，不再是骨架。
    rememberDetail({ ...card, pending: false })
  }
  schedule()
}

/** 当前学习集的详情已全部补齐。 */
export function finishCardTopic(): void {
  loading = false
  complete = true
  schedule(true)
}

/** 读取失败时给出空列表，避免界面停在另一个学习集的内容上。 */
export function failCardTopic(): void {
  order = []
  loading = false
  complete = true
  schedule(true)
}

/** 取出某个学习集缓存的骨架。 */
export function readTopicSkeletons(id: string): MnCard[] | null {
  return topics.get(id) ?? null
}

/** 测试与形态切换时清空全部缓存。 */
export function resetCardStore(): void {
  detail.clear()
  topics.clear()
  detailCount = 0
  topicId = null
  order = []
  cards = []
  loading = false
  complete = false
  schedule(true)
}
