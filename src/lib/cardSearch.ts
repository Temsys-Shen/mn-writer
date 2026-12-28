import type { MnCard } from '../types'

/** 搜索文本按卡片缓存。卡片对象不变时不必重新拼接，击键时省下整表的开销。 */
const searchText = new WeakMap<MnCard, string>()

/** 搜索索引。卡片集合不变时复用，不必每次击键都扫一遍。 */
interface SearchIndex {
  cards: MnCard[]
  texts: string[]
}

let searchIndex: SearchIndex = { cards: [], texts: [] }

/** 让索引与卡片集合保持一致。集合没变时直接返回旧索引。 */
function indexOf(cards: MnCard[]): SearchIndex {
  if (searchIndex.cards === cards) return searchIndex
  const texts = cards.map((card) => cardSearchText(card))
  searchIndex = { cards, texts }
  return searchIndex
}

export function cardSearchText(card: MnCard): string {
  const cached = searchText.get(card)
  if (cached !== undefined) return cached
  const text = [
    card.title,
    card.excerpt,
    ...card.comments.map((comment) => comment.text),
    card.documentTitle,
    ...card.tags,
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase()
  searchText.set(card, text)
  return text
}

export function matchCard(card: MnCard, query: string): boolean {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return true
  return cardSearchText(card).includes(trimmed)
}

export function filterCards(cards: MnCard[], query: string | undefined): MnCard[] {
  if (!query) return cards
  const needle = query.trim().toLowerCase()
  if (!needle) return cards
  const index = indexOf(cards)
  const result: MnCard[] = []
  const texts = index.texts
  for (let position = 0; position < texts.length; position += 1) {
    const card = cards[position]
    if (card && texts[position]?.includes(needle)) result.push(card)
  }
  return result
}
