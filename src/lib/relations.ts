/**
 * 卡片关联。
 *
 * 关联依据有四种：同一条文献、同一个文献条目、共享标签、内容相近。
 * 每条关联都给出理由，作者据此判断这张卡片值不值得跟过去看。
 */

import type { MnCard } from '../types'
import { normalizeText, termCounts } from './tokenize'

export type RelationKind = 'citation' | 'document' | 'tag' | 'content'

const CONTENT_WEIGHT = 0.5
const TAG_WEIGHT = 0.26
const MAX_TAG_SCORE = 0.62
/** 参与内容候选的稀有 n-gram 数量。 */
const RARE_GRAM_LIMIT = 24
/** 单次关联计算允许收集的内容候选数量。 */
const CONTENT_CANDIDATE_LIMIT = 800
/** 参与关联的卡片文字长度上限。 */
const RELATION_TEXT_LIMIT = 8192

const gramCache = new WeakMap<MnCard, Set<string>>()

/** 卡片里参与内容关联的字符 n-gram。同一对象只切分一次。 */
export function contentGramsOf(card: MnCard): Set<string> {
  const cached = gramCache.get(card)
  if (cached) return cached
  const text = [
    card.title,
    card.excerpt,
    card.preview ?? '',
    ...card.comments.map((comment) => comment.text),
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, RELATION_TEXT_LIMIT)
  const grams = new Set(termCounts(text).keys())
  gramCache.set(card, grams)
  return grams
}

/** 两个字符 n-gram 集合的 Jaccard 相似度。 */
export function gramJaccard(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0
  let shared = 0
  for (const gram of left) {
    if (right.has(gram)) shared += 1
  }
  const union = left.size + right.size - shared
  return union === 0 ? 0 : shared / union
}

function sortKey(card: MnCard): string {
  return card.title.trim() || card.documentTitle?.trim() || ''
}

function citationKey(card: MnCard): string {
  return card.citationKey?.trim().toLowerCase() ?? ''
}

function documentKey(card: MnCard): string {
  return normalizeText(card.documentTitle ?? '')
}

export interface CardRelation {
  card: MnCard
  kind: RelationKind
  score: number
  reason: string
}

export interface RelationIndex {
  /** 当前参与关联的卡片。 */
  cards: MnCard[]
  /** 卡片标识到卡片。 */
  cardById: Map<string, MnCard>
  /** 卡片标识到内容 n-gram 集合。 */
  grams: Map<string, Set<string>>
  /** n-gram 到包含该片段的卡片标识。 */
  gramPostings: Map<string, Set<string>>
  /** 文献条目到卡片标识。 */
  byCitation: Map<string, Set<string>>
  /** 文献名到卡片标识。 */
  byDocument: Map<string, Set<string>>
  /** 标签到卡片标识。 */
  byTag: Map<string, Set<string>>
}

function addPosting(index: Map<string, Set<string>>, key: string, id: string): void {
  if (!key) return
  let ids = index.get(key)
  if (!ids) {
    ids = new Set()
    index.set(key, ids)
  }
  ids.add(id)
}

function removePosting(index: Map<string, Set<string>>, key: string, id: string): void {
  const ids = index.get(key)
  if (!ids) return
  ids.delete(id)
  if (ids.size === 0) index.delete(key)
}

export function addRelationProfile(
  index: RelationIndex,
  card: MnCard,
  grams: Set<string>,
): void {
  index.grams.set(card.id, grams)
  for (const gram of grams) addPosting(index.gramPostings, gram, card.id)
  addPosting(index.byCitation, citationKey(card), card.id)
  addPosting(index.byDocument, documentKey(card), card.id)
  for (const tag of card.tags) addPosting(index.byTag, tag, card.id)
}

export function removeRelationProfile(index: RelationIndex, card: MnCard): void {
  const grams = index.grams.get(card.id)
  if (grams) {
    for (const gram of grams) removePosting(index.gramPostings, gram, card.id)
    index.grams.delete(card.id)
  }
  removePosting(index.byCitation, citationKey(card), card.id)
  removePosting(index.byDocument, documentKey(card), card.id)
  for (const tag of card.tags) removePosting(index.byTag, tag, card.id)
  index.cardById.delete(card.id)
}

export function createRelationIndex(cards: MnCard[] = []): RelationIndex {
  const index: RelationIndex = {
    cards: [],
    cardById: new Map(),
    grams: new Map(),
    gramPostings: new Map(),
    byCitation: new Map(),
    byDocument: new Map(),
    byTag: new Map(),
  }
  for (const card of cards) {
    index.cards.push(card)
    index.cardById.set(card.id, card)
    addRelationProfile(index, card, contentGramsOf(card))
  }
  return index
}

/** 卡片弹层反复打开时复用同一份关联索引。 */
let cachedCards: MnCard[] | null = null
let cachedIndex: RelationIndex | null = null

export function buildRelationIndex(cards: MnCard[]): RelationIndex {
  if (cachedCards === cards && cachedIndex) return cachedIndex
  cachedCards = cards
  cachedIndex = createRelationIndex(cards)
  return cachedIndex
}

/** 合并结构关系与稀有内容 n-gram 命中的候选。 */
function relationCandidates(target: MnCard, targetGrams: Set<string>, index: RelationIndex): string[] {
  const candidates = new Set<string>()
  const add = (ids: Set<string> | undefined): void => {
    if (!ids) return
    for (const id of ids) candidates.add(id)
  }

  add(index.byCitation.get(citationKey(target)))
  add(index.byDocument.get(documentKey(target)))
  for (const tag of target.tags) add(index.byTag.get(tag))

  const rare = [...targetGrams]
    .map((gram) => ({ gram, size: index.gramPostings.get(gram)?.size ?? 0 }))
    .filter((entry) => entry.size > 1)
    .sort((left, right) => left.size - right.size || left.gram.localeCompare(right.gram))
    .slice(0, RARE_GRAM_LIMIT)

  for (const entry of rare) {
    const ids = index.gramPostings.get(entry.gram)
    if (!ids) continue
    for (const id of ids) {
      if (id === target.id) continue
      candidates.add(id)
      if (candidates.size >= CONTENT_CANDIDATE_LIMIT) return [...candidates]
    }
  }
  return [...candidates]
}

/**
 * 找出与目标卡片相关的其他卡片。
 *
 * 关联按得分降序排列，同分时按卡片标题排序。
 */
export function findCardRelations(
  target: MnCard,
  cards: MnCard[],
  limit = 6,
  providedIndex?: RelationIndex,
): CardRelation[] {
  if (limit <= 0) return []
  const index = providedIndex ?? buildRelationIndex(cards)
  const targetCard = index.cardById.get(target.id) ?? target
  const targetGrams = index.grams.get(target.id) ?? contentGramsOf(target)
  const targetKey = citationKey(targetCard)
  const targetDocument = documentKey(targetCard)

  const relations: CardRelation[] = []
  for (const id of relationCandidates(targetCard, targetGrams, index)) {
    const card = index.cardById.get(id)
    if (!card || card.id === target.id) continue
    let score = 0
    let kind: RelationKind = 'content'
    let reason = ''

    const key = citationKey(card)
    if (targetKey && key === targetKey) {
      score = 1
      kind = 'citation'
      reason = card.citationKey ?? '同一文献条目'
    } else if (targetDocument && documentKey(card) === targetDocument) {
      score = 0.78
      kind = 'document'
      reason = card.documentTitle ?? '同一篇文献'
    }

    const targetTags = new Set(targetCard.tags)
    const tags = card.tags.filter((tag) => targetTags.has(tag))
    const tagScore = Math.min(tags.length * TAG_WEIGHT, MAX_TAG_SCORE)
    if (tagScore > score) {
      score = tagScore
      kind = 'tag'
      reason = tags.slice(0, 3).join('、')
    }

    const similarity = gramJaccard(targetGrams, index.grams.get(id) ?? contentGramsOf(card))
    const contentScore = similarity * CONTENT_WEIGHT
    if (contentScore > score) {
      score = contentScore
      kind = 'content'
      reason = '重合 ' + Math.round(similarity * 100) + '%'
    }

    if (score <= 0.2) continue
    relations.push({ card, kind, score, reason })
  }

  relations.sort(
    (left, right) =>
      right.score - left.score ||
      sortKey(left.card).localeCompare(sortKey(right.card)),
  )
  return relations.slice(0, limit)
}

/** 关联类型的中文说明。 */
export const RELATION_LABELS: Record<RelationKind, string> = {
  citation: '条目',
  document: '文献',
  tag: '标签',
  content: '内容',
}
