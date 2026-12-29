/**
 * 资料库候选。
 *
 * 段落里的关键内容学习集没有覆盖时，资料库里可能还有可用材料。
 * 这里检索一次，把学习集以外的材料交给作者判断。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { getAdapter } from '../mn'
import type { WritingContext } from '../lib/context'
import { longestConceptWord, pickGapQuery } from '../lib/gapQuery'
import type { RelevanceHit } from '../lib/relevance'
import { conceptWordsOf } from '../lib/relevanceStore'
import type { LibraryDocumentHit, LibraryNoteHit, MnCard } from '../types'

export type LibrarySuggestStatus = 'idle' | 'loading' | 'done' | 'error'

export interface LibrarySuggestState {
  status: LibrarySuggestStatus
  query: string
  notes: LibraryNoteHit[]
  documents: LibraryDocumentHit[]
}

interface LibrarySuggestOptions {
  /** 当前写作上下文。 */
  context: WritingContext | null
  /** 相关面板命中的卡片。 */
  hits: RelevanceHit[]
  /** 学习集里的卡片。 */
  cards: MnCard[]
}

const INITIAL_STATE: LibrarySuggestState = {
  status: 'idle',
  query: '',
  notes: [],
  documents: [],
}

/** 候选条数上限。 */
const SUGGEST_LIMIT = 4
/** 段落停止输入以后再检索，避免每次击键都请求宿主。 */
const SUGGEST_DELAY = 420
/** 空的词集合。引用稳定，不会触发重算。 */
const EMPTY_WORDS = new Set<string>()

export function useLibrarySuggest({
  context,
  hits,
  cards,
}: LibrarySuggestOptions): LibrarySuggestState {
  const adapter = useMemo(() => getAdapter(), [])
  const [state, setState] = useState<LibrarySuggestState>(INITIAL_STATE)
  const sequence = useRef(0)
  const coveredWords = useMemo(() => {
    const words = new Set<string>()
    for (const hit of hits) {
      for (const word of conceptWordsOf(hit.card)) words.add(word)
    }
    return words
  }, [hits])
  const paragraph = context?.paragraph ?? ''

  /**
   * 学习集里出现过的概念词。
   *
   * 逐卡分词在主线程上很慢，卡片数量一多就是持续的开销。
   * 没有段落上下文时不必算，缺料检索本来也不会发起。
   */
  const knownWords = useMemo(
    () => {
      if (!paragraph) return EMPTY_WORDS
      const words = new Set<string>()
      for (const card of cards) {
        for (const word of conceptWordsOf(card)) words.add(word)
      }
      return words
    },
    [cards, paragraph],
  )

  // 段落里最长的词是作者正在写的内容。命中卡片没有提到这个词，
  // 并且学习集里也没有这个词，说明材料缺失。
  const key = longestConceptWord(paragraph)
  const missing = key !== '' && !coveredWords.has(key) && !knownWords.has(key)
  const known = useMemo(
    () => new Set([...coveredWords, ...knownWords]),
    [coveredWords, knownWords],
  )
  const query = missing ? pickGapQuery(paragraph, known) : ''
  /** 学习集里的卡片标识，用来排除已经在学习集里的命中。 */
  const learningIds = useMemo(() => new Set(cards.map((card) => card.id)), [cards])

  useEffect(() => {
    if (!query) return
    const current = sequence.current + 1
    sequence.current = current
    const timer = window.setTimeout(() => {
      void adapter
        .searchLibrary(query)
        .then((result) => {
          if (sequence.current !== current) return
          const notes = result.notes
            .filter((note) => !learningIds.has(note.id))
            .slice(0, SUGGEST_LIMIT)
          const documents = result.documents.slice(0, SUGGEST_LIMIT)
          setState({ status: 'done', query, notes, documents })
        })
        .catch(() => {
          if (sequence.current !== current) return
          setState({ status: 'error', query, notes: [], documents: [] })
        })
    }, SUGGEST_DELAY)
    return () => window.clearTimeout(timer)
  }, [adapter, learningIds, query])

  if (!query) return INITIAL_STATE
  // 检索词已经变化，说明上一次的结果不再对应当前段落。
  if (state.query !== query) {
    return { status: 'loading', query, notes: [], documents: [] }
  }
  return state
}
