/**
 * 相关卡片的正文与片段定位。
 *
 * 正文与标题文字相同时只算标题，正文不再重复计入。
 * 片段围绕稀有度最高的命中词截取，让作者看到卡片讲了什么。
 */

import type { MnCard } from '../types'
import { sameText } from './cardSummary'

/** 原文片段的最长字数。 */
const MAX_PASSAGE_LENGTH = 90
const SENTENCE_BOUNDARY = /[。！？；.!?;]/

/** 卡片正文，标题与正文重复时返回空串。 */
export function cardContentOf(card: MnCard): string {
  const excerpt = card.excerpt.trim()
  if (!excerpt) return card.preview?.trim() ?? ''
  return sameText(excerpt, card.title) ? '' : excerpt
}

/** 取命中位置所在的句子，过长时截断。 */
function extractPassage(text: string, position: number): string {
  const isBoundary = (index: number): boolean => {
    const char = text[index] ?? ''
    if (!SENTENCE_BOUNDARY.test(char)) return false
    if (char === '.' || char === '…') {
      const before = text[index - 1] ?? ''
      const after = text[index + 1] ?? ''
      if (/\d/.test(before) && /\d/.test(after)) return false
    }
    return true
  }
  let start = 0
  for (let index = position - 1; index >= 0 && position - index < MAX_PASSAGE_LENGTH; index -= 1) {
    if (isBoundary(index)) {
      start = index + 1
      break
    }
  }
  let end = text.length
  for (let index = position; index < text.length && index - position < MAX_PASSAGE_LENGTH; index += 1) {
    if (isBoundary(index)) {
      end = index + 1
      break
    }
  }
  const slice = text.slice(start, end).trim()
  if (slice.length <= MAX_PASSAGE_LENGTH) return slice
  return `${slice.slice(0, MAX_PASSAGE_LENGTH)}…`
}

/** 正文与批注里稀有度最高的命中词所在句子。 */
export function findPassage(
  card: MnCard,
  terms: string[],
  idf: Map<string, number>,
): string {
  const sources = [card.excerpt, ...card.comments.map((comment) => comment.text)].filter(
    (value): value is string => Boolean(value && value.trim()),
  )
  let best = { text: '', weight: -1 }
  for (const source of sources) {
    const text = source.replace(/\s+/g, ' ').trim()
    for (const term of terms) {
      let from = 0
      for (;;) {
        const at = text.indexOf(term, from)
        if (at < 0) break
        const weight = idf.get(term) ?? 0
        if (weight > best.weight) {
          best = { text: extractPassage(text, at), weight }
        }
        from = at + 1
      }
    }
  }
  if (best.text) return best.text
  const fallback = sources[0]?.replace(/\s+/g, ' ').trim() ?? ''
  return fallback.length > MAX_PASSAGE_LENGTH
    ? `${fallback.slice(0, MAX_PASSAGE_LENGTH)}…`
    : fallback
}

/** 引用来源卡片没有命中词时的片段。 */
export function citedPassage(card: MnCard): string {
  const excerpt = card.excerpt.replace(/\s+/g, ' ').trim()
  return excerpt.length > MAX_PASSAGE_LENGTH
    ? `${excerpt.slice(0, MAX_PASSAGE_LENGTH)}…`
    : excerpt
}
