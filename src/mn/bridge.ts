import type { MnAdapter, MnConnection } from '../types'
import { filterCards as filterCardsByQuery } from '../lib/cardSearch'
import { loadCardDirect, loadCards, loadNativeCardBatch, loadTree } from './cards'
import { skeletonCard } from './cardShape'
import {
  beginCardTopic,
  commitCardTopic,
  failCardTopic,
  getCardSnapshot,
  hasCardDetail,
  mergeCardDetails,
  readCard,
  readTopicSkeletons,
  subscribeCards,
} from './cardStore'
import { searchLibrary as searchLibraryInMn } from './library'
import { callNative, nativeBridgeAvailable } from './native'
import { hasNativeBridge, hostOn } from './host'
import { watchStudySet } from './studySet'
import {
  BridgeCallError,
  BridgeUnavailableError,
  callBridge,
  readCapabilities,
  supportsRoute,
} from './client'

interface UiState {
  state?: {
    topicid?: string
    focusnoteid?: string
  }
}

interface ContextResponse {
  studySet?: {
    topicid?: string
    title?: string
  }
}

const LIVE_EVENTS = ['excerpt', 'comments', 'synced', 'undo', 'imported']

/** 嵌入形态下待推送的卡片标识。 */
let pendingPush: string[] = []
let pushTimer: number | null = null

/**
 * 把视口里待读的卡片攒成一批再发。
 *
 * 发一次就是一次协议跳转，
 * 滚动过程中逐次发送会把页面拖住。
 */
function queueCardPush(ids: string[]): void {
  for (const id of ids) {
    if (!pendingPush.includes(id)) pendingPush.push(id)
  }
  if (pushTimer !== null) return
  pushTimer = window.setTimeout(() => {
    pushTimer = null
    const batch = pendingPush.slice(0, 24)
    pendingPush = []
    if (batch.length === 0) return
    void callNative('cards:push', { noteIds: batch }, 15_000).catch(() => undefined)
  }, 120)
}

function describeError(error: unknown): string {
  if (error instanceof BridgeUnavailableError) return '当前页面没有 MarginNote 桥接'
  if (error instanceof BridgeCallError) return error.message
  if (error instanceof Error) return error.message
  return '无法读取 MarginNote 数据'
}

export function createBridgeAdapter(): MnAdapter {
  let connection: MnConnection = { state: 'connecting' }
  let topicId: string | null = null
  let live = false
  let eventsBound = false
  let requestSeq = 0
  /** 正在读取详情的卡片，避免同一张卡片被读多次。 */
  const detailInFlight = new Set<string>()
  const connectionListeners = new Set<() => void>()
  const changeListeners = new Set<() => void>()

  const setConnection = (next: MnConnection) => {
    if (JSON.stringify(next) === JSON.stringify(connection)) return
    connection = next
    for (const listener of connectionListeners) listener()
  }

  const notifyChange = () => {
    for (const listener of changeListeners) listener()
  }

  const readTopicTitle = async (activeTopic: string): Promise<string | undefined> => {
    try {
      const context = await callBridge<ContextResponse>('/context', undefined, 2_500)
      const studySet = context.studySet
      if (studySet?.topicid === activeTopic) return studySet.title?.trim() || undefined
    } catch {
      // 旧版 MarginNote 没有 /context，学习集标题按缺省处理。
    }
    return undefined
  }

  const bindEvents = () => {
    if (eventsBound) return
    eventsBound = true
    for (const event of LIVE_EVENTS) {
      try {
        hostOn(event, () => {
          if (!live) {
            live = true
            if (connection.state === 'connected') setConnection({ ...connection, live: true })
          }
          notifyChange()
        })
      } catch {
        // 未在插件清单里声明的事件收不到推送，按静默模式继续。
      }
    }
    // 学习集切换由原生生命周期事件触发，轮询只做兜底。
    watchStudySet(
      () => topicId,
      () => {
        notifyChange()
      },
    )
  }

  return {
    kind: 'bridge',
    async listCards(query?: string) {
      const seq = requestSeq + 1
      requestSeq = seq
      const commit = (next: MnConnection) => {
        if (seq === requestSeq) setConnection(next)
      }

      try {
        if (connection.state !== 'connected') commit({ state: 'connecting' })
        const capabilities = await readCapabilities()
        if (!supportsRoute(capabilities, 'GET', '/study-sets/{id}/tree')) {
          commit({
            state: 'error',
            message: '当前 MarginNote 版本缺少学习集接口，请更新 MarginNote',
          })
          failCardTopic()
          return []
        }

        const ui = await callBridge<UiState>('/ui-state')
        const activeTopic = ui.state?.topicid
        if (!activeTopic) {
          topicId = null
          failCardTopic()
          commit({ state: 'empty', reason: '打开一个学习集后，卡片会出现在这里' })
          return []
        }

        topicId = activeTopic
        bindEvents()
        // 先用缓存的骨架把列表顶起来，脑图读回来以后再替换。
        beginCardTopic(activeTopic, readTopicSkeletons(activeTopic) ?? [])
        commit({
          state: 'connected',
          topicId: activeTopic,
          apiVersion: capabilities.bridgeApiVersion,
          cardCount: getCardSnapshot().cards.length,
          truncated: false,
          live,
        })

        const [topicTitle, tree] = await Promise.all([
          readTopicTitle(activeTopic),
          loadTree(activeTopic),
        ])
        if (seq !== requestSeq || topicId !== activeTopic) {
          return filterCardsByQuery(getCardSnapshot().cards, query?.trim().toLowerCase())
        }
        commitCardTopic(activeTopic, tree.nodes.map(skeletonCard))
        commit({
          state: 'connected',
          topicId: activeTopic,
          topicTitle,
          apiVersion: capabilities.bridgeApiVersion,
          cardCount: tree.nodes.length,
          truncated: tree.truncated,
          live,
        })
        return filterCardsByQuery(getCardSnapshot().cards, query?.trim().toLowerCase())
      } catch (error) {
        commit({ state: 'error', message: describeError(error) })
        return []
      }
    },
    getCardsSnapshot() {
      return getCardSnapshot()
    },
    subscribeCards(listener: () => void) {
      return subscribeCards(listener)
    },
    async ensureCard(id: string) {
      if (!id) return null
      if (hasCardDetail(id)) return readCard(id)
      // 同一张卡片已经在读时直接给出骨架，不重复发起请求。
      if (detailInFlight.has(id)) return readCard(id)
      detailInFlight.add(id)
      const card = await loadCardDirect(id)
      detailInFlight.delete(id)
      if (card) mergeCardDetails([card])
      return card ?? readCard(id)
    },
    async ensureCards(ids: string[]) {
      // 视口里的卡片一次读完，宿主调用次数与滚动次数成正比，
      // 而不是与卡片总数成正比。
      const wanted = ids.filter((id) => Boolean(id) && !hasCardDetail(id))
      if (wanted.length === 0) return
      // 嵌入形态下页面读到数据要走一次协议跳转，
      // 原生层能直连数据库，因此由原生层读好再推过来。
      if (!hasNativeBridge()) {
        queueCardPush(wanted.slice(0, 24))
        return
      }
      const cards = await loadNativeCardBatch(wanted)
      if (cards.length > 0) mergeCardDetails(cards)
    },
    async getCards(ids: string[]) {
      try {
        return await loadCards(ids, topicId ?? undefined)
      } catch {
        return []
      }
    },
    async getSelectedCardIds() {
      if (nativeBridgeAvailable()) {
        try {
          const result = await callNative<{ noteIds?: string[] }>('selection:list')
          const ids = Array.isArray(result?.noteIds) ? result.noteIds : []
          return ids.map((id) => String(id).trim()).filter(Boolean)
        } catch {
          // 原生选区读取失败时回落到界面状态接口。
        }
      }
      try {
        const ui = await callBridge<UiState>('/ui-state')
        const focused = ui.state?.focusnoteid?.trim()
        return focused ? [focused] : []
      } catch {
        return []
      }
    },
    focusCard(id: string) {
      void callBridge(`/notes/${encodeURIComponent(id)}/focus`, {
        method: 'POST',
        body: topicId ? { topicid: topicId } : {},
      }).catch(() => undefined)
    },
    async searchLibrary(query: string) {
      const trimmed = query.trim()
      if (!trimmed) return { notes: [], documents: [], truncated: false }
      try {
        return await searchLibraryInMn(trimmed)
      } catch {
        // 检索失败时按无结果处理，写作过程不被打断。
        return { notes: [], documents: [], truncated: false }
      }
    },
    async locateDocument(id: string) {
      try {
        await callBridge(`/documents/${encodeURIComponent(id)}/locate`, { method: 'POST' })
        return true
      } catch {
        return false
      }
    },
    getConnection() {
      return connection
    },
    subscribeConnection(listener: () => void) {
      connectionListeners.add(listener)
      return () => connectionListeners.delete(listener)
    },
    subscribeChange(listener: () => void) {
      changeListeners.add(listener)
      return () => changeListeners.delete(listener)
    },
  }
}
