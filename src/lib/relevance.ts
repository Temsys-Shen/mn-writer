/**
 * 卡片相关度引擎。
 *
 * 检索使用分字段 BM25F。中文按字符二元组切分，英文、数字、年份与百分比
 * 按完整词项切分，保留精确的字面锚点；素材卡通常短，标题、术语与数字
 * 构成最可靠的关联信号，不再需要向量模型。
 *
 * 字段权重沿用原有取值：标题 3.2，正文 3，标签 2.4，文献 1.6，批注 0.85。
 * 每个字段按自身平均长度归一后合并为加权词频。
 */

import type { MnCard } from '../types'
import { feedbackFactor, type CardFeedbackValue } from './cardFeedback'
import { usageFactor } from './knowledge'
import { cardContentOf, citedPassage, findPassage } from './relevancePassage'
import { termCounts } from './tokenize'

export type RelevanceField = 'title' | 'content' | 'tags' | 'document' | 'comments'

/** 字段权重。 */
const FIELD_WEIGHTS: Record<RelevanceField, number> = {
  title: 3.2,
  content: 3,
  tags: 2.4,
  document: 1.6,
  comments: 0.85,
}

const FIELD_LABELS: Record<RelevanceField, string> = {
  title: '标题',
  content: '正文',
  tags: '标签',
  document: '文献',
  comments: '批注',
}

/** BM25F 中的自由参数。 */
const BM25_K1 = 1.2
/** BM25F 长度归一化强度。 */
const BM25_B = 0.75
/** 低于该逆文档频率的词视为噪声，不参与打分。 */
const MIN_IDF = 0.35
/** 命中权重低于该值的卡片不进入结果。 */
const MIN_SCORE = 0.25

/** 卡片画像：各字段词频与字段总词数。 */
export interface CardProfile {
  id: string
  card: MnCard
  fields: Record<RelevanceField, Map<string, number>>
  /** 全部检索词，用于 Jaccard 覆盖率。 */
  terms: Set<string>
  /** 各字段词总数，用于长度归一。 */
  fieldLengths: Record<RelevanceField, number>
  /** 全部检索词总数。 */
  total: number
}

/** 检索索引。 */
export interface RelevanceIndex {
  profiles: Map<string, CardProfile>
  /** 检索词到逆文档频率。 */
  idf: Map<string, number>
  /** 各字段平均长度。 */
  avgFieldLengths: Record<RelevanceField, number>
  docCount: number
}

/** 空索引，没有写作上下文时直接复用。 */
export const EMPTY_RELEVANCE_INDEX: RelevanceIndex = {
  profiles: new Map(),
  idf: new Map(),
  avgFieldLengths: {
    title: 0,
    content: 0,
    tags: 0,
    document: 0,
    comments: 0,
  },
  docCount: 0,
}

/** 为一批卡片建立 BM25F 索引。 */
export function buildRelevanceIndex(cards: MnCard[]): RelevanceIndex {
  const profiles = new Map<string, CardProfile>()
  const documentFrequency = new Map<string, number>()
  const fieldLengthsSum: Record<RelevanceField, number> = {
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

  for (const card of cards) {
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
    let total = 0
    for (const field of Object.keys(FIELD_WEIGHTS) as RelevanceField[]) {
      let length = 0
      for (const count of fields[field].values()) length += count
      fieldLengths[field] = length
      total += length
    }
    const unique = new Set<string>()
    for (const map of Object.values(fields)) {
      for (const term of map.keys()) unique.add(term)
    }
    for (const term of unique) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1)
    }
    for (const field of Object.keys(fieldLengthsSum) as RelevanceField[]) {
      fieldLengthsSum[field] += fieldLengths[field]
      if (fieldLengths[field] > 0) fieldDocCount[field] += 1
    }
    profiles.set(card.id, { id: card.id, card, fields, terms: unique, fieldLengths, total })
  }

  const docCount = Math.max(cards.length, 1)
  const avgFieldLengths: Record<RelevanceField, number> = {
    title: fieldLengthsSum.title / Math.max(fieldDocCount.title, 1),
    content: fieldLengthsSum.content / Math.max(fieldDocCount.content, 1),
    tags: fieldLengthsSum.tags / Math.max(fieldDocCount.tags, 1),
    document: fieldLengthsSum.document / Math.max(fieldDocCount.document, 1),
    comments: fieldLengthsSum.comments / Math.max(fieldDocCount.comments, 1),
  }
  const idf = new Map<string, number>()
  for (const [term, frequency] of documentFrequency) {
    idf.set(term, Math.log(1 + (docCount - frequency + 0.5) / (frequency + 0.5)))
  }
  return { profiles, idf, avgFieldLengths, docCount }
}

export interface RelevanceQuery {
  /** 当前写作段落或选区的文字。 */
  text: string
  /** 所在标题，作为补充线索。 */
  heading?: string
  /** 上一段的文字，权重低于当前段落。 */
  previous?: string
}

export interface RelevanceHit {
  card: MnCard
  score: number
  /** 归一化到 0 至 1 的覆盖率。 */
  coverage: number
  /** 命中的字段。 */
  fields: RelevanceField[]
  /** 命中的检索词，供界面标出关联点。 */
  terms: string[]
  /** 来源里与当前写作对应的原文片段。 */
  passage: string
  /** 这张卡片是正文里写下的引用所对应的来源。 */
  cited: boolean
  /** 保留字段以兼容现有组件，概念扩展已移除后不再产生。 */
  via?: { term: string; bridge: string }
}

export interface RelevanceOptions {
  /** 排除的卡片，例如正文已经插入的卡片。 */
  excludeIds?: Set<string>
  /** 候选卡片标识，由反向表提供；未指定时遍历全部卡片。 */
  candidateIds?: Set<string>
  /** 作者对检索结果的判断，用于调整得分。 */
  feedback?: Map<string, CardFeedbackValue>
  /** 卡片在历次写作中的使用次数。 */
  usage?: Map<string, number>
  /** 正文里写下的引用所对应的卡片，排在最前。 */
  citedIds?: Set<string>
  /** 返回数量上限。 */
  limit?: number
}

/** 查询分段词频：当前段落、标题与前文段落。 */
function queryTermCounts(query: RelevanceQuery): Map<string, number> {
  const counts = new Map<string, number>()
  const add = (text: string | undefined, weight: number): void => {
    if (!text) return
    for (const [term, freq] of termCounts(text)) {
      counts.set(term, (counts.get(term) ?? 0) + freq * weight)
    }
  }
  add(query.text, 1)
  add(query.heading, 0.8)
  add(query.previous, 0.45)
  return counts
}

/** 按查询检索相关卡片。 */
export function searchRelevantCards(
  index: RelevanceIndex,
  query: RelevanceQuery,
  options: RelevanceOptions = {},
): RelevanceHit[] {
  const limit = options.limit ?? 6
  const exclude = options.excludeIds
  if (limit <= 0) return []

  const queryTerms = queryTermCounts(query)
  if (queryTerms.size === 0) return []

  const usable: { term: string; idf: number; weight: number }[] = []
  let totalIdf = 0
  for (const [term, weight] of queryTerms) {
    const idf = index.idf.get(term) ?? 0
    if (idf < MIN_IDF) continue
    usable.push({ term, idf, weight })
    totalIdf += idf * weight
  }
  if (usable.length === 0 || totalIdf <= 0) return []

  const hits: RelevanceHit[] = []
  for (const profile of index.profiles.values()) {
    if (exclude?.has(profile.id)) continue
    if (options.candidateIds && !options.candidateIds.has(profile.id)) continue
    let score = 0
    let shared = 0
    const scored: { term: string; idf: number; fields: RelevanceField[] }[] = []

    for (const item of usable) {
      let weight = 0
      const fields: RelevanceField[] = []
      for (const field of Object.keys(FIELD_WEIGHTS) as RelevanceField[]) {
        const count = profile.fields[field].get(item.term)
        if (!count) continue
        fields.push(field)
        const fieldLength = profile.fieldLengths[field] ?? 0
        const avgLength = index.avgFieldLengths[field] ?? 0
        const normDenom = 1 - BM25_B + BM25_B * (fieldLength / Math.max(avgLength, 1))
        const fieldFreq = count / Math.max(normDenom, 1e-9)
        weight += FIELD_WEIGHTS[field] * fieldFreq
      }
      if (weight <= 0) continue
      score += item.idf * item.weight * (weight * (BM25_K1 + 1)) / (weight + BM25_K1)
      shared += 1
      scored.push({ term: item.term, idf: item.idf, fields })
    }

    if (score <= 0) continue
    const union = queryTerms.size + profile.terms.size - shared
    const coverage = union > 0 ? shared / union : 0
    const factor = feedbackFactor(options.feedback?.get(profile.card.id))
    const finalScore =
      score * (0.6 + 0.8 * coverage) * factor * usageFactor(options.usage?.get(profile.card.id))
    if (finalScore < MIN_SCORE) continue

    const terms = scored
      .slice()
      .sort((left, right) => right.idf - left.idf)
      .map((item) => item.term)
    hits.push({
      card: profile.card,
      score: finalScore,
      coverage,
      fields: [...new Set(scored.flatMap((item) => item.fields))],
      terms: terms.slice(0, 8),
      passage: findPassage(profile.card, terms, index.idf),
      cited: options.citedIds?.has(profile.card.id) ?? false,
    })
  }

  for (const id of options.citedIds ?? []) {
    if (hits.length >= limit) break
    if (exclude?.has(id)) continue
    if (hits.some((hit) => hit.card.id === id)) continue
    const profile = index.profiles.get(id)
    if (!profile) continue
    hits.push({
      card: profile.card,
      score: 0,
      coverage: 0,
      fields: [],
      terms: [],
      passage: citedPassage(profile.card),
      cited: true,
    })
  }

  hits.sort((left, right) => {
    const tier =
      feedbackTier(options.feedback?.get(left.card.id), left.cited) -
      feedbackTier(options.feedback?.get(right.card.id), right.cited)
    if (tier !== 0) return tier
    return right.score - left.score || right.coverage - left.coverage
  })
  return hits.slice(0, limit)
}

function feedbackTier(value: CardFeedbackValue | undefined, cited: boolean): number {
  if (value === 1) return 0
  if (cited) return 1
  if (value === -1) return 3
  return 2
}

/** 命中字段的中文说明，用于解释推荐理由。 */
export function relevanceFieldLabel(field: RelevanceField): string {
  return FIELD_LABELS[field]
}
