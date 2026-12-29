/** 卡片内容哈希，用于增量索引比较与画像复用。 */

import type { MnCard } from '../types'

/** 参与哈希的字段长度上限。 */
const HASH_TEXT_LIMIT = 4096

function hashString(text: string): string {
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function cardHash(card: MnCard): string {
  const clip = (text: string): string =>
    text.length > HASH_TEXT_LIMIT ? text.slice(0, HASH_TEXT_LIMIT) : text
  return hashString(
    [
      clip(card.title),
      clip(card.excerpt),
      clip(card.preview ?? ''),
      clip(card.tags.join('\u0001')),
      clip(card.documentTitle ?? ''),
      clip(card.citationKey ?? ''),
      clip(card.comments.map((comment) => comment.text).join('\u0001')),
    ].join('\u0000'),
  )
}
