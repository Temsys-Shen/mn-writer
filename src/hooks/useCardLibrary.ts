/**
 * 学习集卡片。
 *
 * 卡片由适配器写入外部存储，界面通过 useSyncExternalStore 读取，
 * 批次到达时不需要整表重新渲染。
 */

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import type { MnAdapter, MnCard } from '../types'

export interface CardLibrary {
  /** 学习集里的卡片，骨架与已就绪的详情混排。 */
  cards: MnCard[]
  /** 是否正在读取卡片。 */
  loading: boolean
  /** 详情是否已全部补齐。 */
  complete: boolean
  /** 当前学习集标识。 */
  topicId: string | null
  /** 卡片行进入视口时补齐详情。 */
  ensureCards: (ids: string[]) => void
  /** 重新读取卡片。 */
  refresh: (options?: { silent?: boolean }) => Promise<void>
}

export function useCardLibrary(adapter: MnAdapter): CardLibrary {
  const snapshot = useSyncExternalStore(
    adapter.subscribeCards,
    adapter.getCardsSnapshot,
    adapter.getCardsSnapshot,
  )
  const running = useRef(false)
  const pending = useRef(false)

  const ensureCards = useCallback(
    (ids: string[]) => {
      void adapter.ensureCards(ids)
    },
    [adapter],
  )

  const refresh = useCallback(
    async () => {
      // 读取期间又来了新的变化时，等这一次结束后再补一次，
      // 既不并发堆叠请求，也不丢掉最后一次变化。
      if (running.current) {
        pending.current = true
        return
      }
      running.current = true
      try {
        do {
          pending.current = false
          try {
            await adapter.listCards()
          } catch {
            // 读取失败时由适配器给出连接状态，界面按空列表处理。
          }
        } while (pending.current)
      } finally {
        running.current = false
      }
    },
    [adapter],
  )

  useEffect(() => {
    // 挂载后读取一次学习集卡片，结果由适配器写回存储。
    void refresh()
  }, [refresh])

  useEffect(() => adapter.subscribeChange(() => {
    void refresh()
  }), [adapter, refresh])

  return {
    cards: snapshot.cards,
    loading: snapshot.loading,
    complete: snapshot.complete,
    topicId: snapshot.topicId,
    ensureCards,
    refresh,
  }
}
