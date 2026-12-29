/**
 * 写作相关度。
 *
 * 以当前写作上下文为查询，读取页面内增量 BM25F 索引给出学习集里的相关卡片。
 */

import type { Editor } from '@tiptap/core'
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { findAssociations, type AssociationHit } from '../lib/associations'
import type { CardFeedbackValue } from '../lib/cardFeedback'
import type { CitationIndex } from '../lib/citationIndex'
import type { WritingContext } from '../lib/context'
import { searchRelevantCards, type RelevanceHit } from '../lib/relevance'
import {
  candidateIdsForTerms,
  getRelevanceSnapshot,
  subscribeRelevance,
  syncRelevanceCards,
} from '../lib/relevanceStore'
import { tokenize } from '../lib/tokenize'
import type { MnCard } from '../types'
import { useWritingContext } from './useWritingContext'

export interface WritingRelevance {
  context: WritingContext | null
  hits: RelevanceHit[]
  associations: AssociationHit[]
}

export interface WritingRelevanceOptions {
  limit?: number
  /** 当前学习集标识。 */
  topicId?: string | null
  /** 作者对检索结果的判断。 */
  feedback?: Map<string, CardFeedbackValue>
  /** 卡片在历次写作中的使用次数。 */
  usage?: Map<string, number>
  /** 正文里的引用与学习集卡片的对应关系。 */
  citationIndex?: CitationIndex
}

export function useWritingRelevance(
  editor: Editor | null,
  cards: MnCard[],
  insertedIds: Set<string>,
  options: WritingRelevanceOptions = {},
): WritingRelevance {
  const context = useWritingContext(editor)
  const limit = options.limit ?? 8
  const feedback = options.feedback
  const usage = options.usage
  const citationIndex = options.citationIndex
  const topicId = options.topicId ?? null

  const store = useSyncExternalStore(
    subscribeRelevance,
    getRelevanceSnapshot,
    getRelevanceSnapshot,
  )

  useEffect(() => {
    syncRelevanceCards(topicId, cards)
  }, [cards, topicId])

  const hits = useMemo(() => {
    if (!context) return []
    const text = context.paragraph || context.previous
    if (!text.trim()) return []
    const query = {
      text,
      heading: context.heading,
      previous: context.previous,
    }
    const terms = tokenize(text)
    for (const term of tokenize(context.heading ?? '')) terms.push(term)
    for (const term of tokenize(context.previous ?? '')) terms.push(term)
    const candidateIds = candidateIdsForTerms(store, terms)

    // 当前段落里写下的引用，其来源卡片排在最前。
    const citedIds = new Set<string>()
    for (const entry of citationIndex?.entries ?? []) {
      if (entry.from < context.pos || entry.from >= context.end) continue
      for (const card of entry.cards) citedIds.add(card.id)
    }
    return searchRelevantCards(store.index, query, {
      excludeIds: insertedIds,
      candidateIds,
      limit,
      feedback,
      usage,
      citedIds,
    })
  }, [citationIndex, context, feedback, insertedIds, limit, store, usage])

  const associations = useMemo(() => {
    if (!context) return []
    return findAssociations(store.relations, hits, {
      excludeIds: insertedIds,
      feedback,
    })
  }, [context, feedback, hits, insertedIds, store.relations])

  return { context, hits, associations }
}
