import type { CardStoreSnapshot, MnAdapter, MnConnection } from '../types'
import { filterCards } from '../lib/cardSearch'
import { allCards, cards } from './mockData'

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const connection: MnConnection = { state: 'mock' }
const snapshot: CardStoreSnapshot = {
  topicId: 'mn-demo-topic',
  cards,
  loading: false,
  complete: true,
}

export function createMockAdapter(): MnAdapter {
  return {
    kind: 'mock',
    async listCards(query?: string) {
      await wait(120)
      return filterCards(cards, query)
    },
    getCardsSnapshot() {
      return snapshot
    },
    subscribeCards() {
      return () => undefined
    },
    async ensureCard(id: string) {
      return allCards.find((card) => card.id === id) ?? null
    },
    async ensureCards(_ids: string[]) {
      // 演示模式的数据本来就是齐的，不需要再读。
    },
    async getCards(ids: string[]) {
      await wait(80)
      const wanted = new Set(ids)
      return allCards.filter((card) => wanted.has(card.id))
    },
    async getSelectedCardIds() {
      return []
    },
    focusCard() {
      // 浏览器演示模式没有 MarginNote 可定位，保留为空实现。
    },
    async searchLibrary(query: string) {
      await wait(120)
      const needle = query.trim().toLowerCase()
      if (!needle) return { notes: [], documents: [], truncated: false }
      const notes = allCards
        .filter((card) => {
          const text = `${card.title} ${card.excerpt} ${card.tags.join(' ')}`.toLowerCase()
          return text.includes(needle)
        })
        .slice(0, 6)
        .map((card) => ({
          id: card.id,
          title: card.title,
          snippet: card.excerpt.slice(0, 80),
          topicId: 'mn-demo-topic',
          topicTitle: card.id.startsWith('mn-lib-') ? 'MN Writer使用手册' : '演示学习集',
        }))
      return { notes, documents: [], truncated: false }
    },
    async locateDocument() {
      // 浏览器演示模式没有 MarginNote 可定位。
      return false
    },
    getConnection() {
      return connection
    },
    subscribeConnection() {
      return () => undefined
    },
    subscribeChange() {
      return () => undefined
    },
  }
}
