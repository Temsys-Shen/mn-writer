/**
 * 学习集变化的观察。
 *
 * 原生层在学习集打开与关闭时推送事件，面板通过两条通道收到：
 * 浮动窗口是页面上的 `mn:` 自定义事件，嵌入脑图区的视图是垫子的事件通道。
 * 面板关闭期间推送的事件会丢，因此再补一条低频轮询。
 *
 * 两条通道给出的学习集标识有时不一致，
 * 因此以界面状态为准，事件只用来触发一次检查。
 */

import { callBridge } from './client'
import { hostOn } from './host'

/** 兜底轮询的间隔。 */
const POLL_INTERVAL = 5_000
/** 单次轮询的超时。 */
const POLL_TIMEOUT = 2_500

interface UiState {
  state?: {
    topicid?: string
  }
}

interface StudySetPayload {
  topicid?: string | null
}

/**
 * 观察学习集变化。
 *
 * `current` 给出当前学习集标识，`onChange` 在标识变化时调用。
 * 返回解除观察的函数。
 */
export function watchStudySet(
  current: () => string | null,
  onChange: () => void,
): () => void {
  // 已经确认过的学习集标识。重复出现不再触发刷新。
  let known = current()
  // 事件触发的检查排在轮询前面，避免同一次切换刷新两遍。
  let checking = false

  const check = async () => {
    if (checking) return
    checking = true
    try {
      const ui = await callBridge<UiState>('/ui-state', undefined, POLL_TIMEOUT)
      const topicId = ui.state?.topicid ?? null
      if (topicId === known) return
      known = topicId
      onChange()
    } catch {
      // 读不到界面状态时等下一次检查。
    } finally {
      checking = false
    }
  }

  const onPayload = (data: unknown) => {
    const payload = (data ?? null) as StudySetPayload | null
    // 事件本身只说明学习集动过，具体标识以界面状态为准。
    if (payload?.topicid === undefined) return
    void check()
  }

  const onWindowEvent = (event: Event) => {
    onPayload((event as CustomEvent<StudySetPayload>).detail)
  }

  let unbindHost: (() => void) | null = null
  try {
    unbindHost = hostOn('study-set-changed', onPayload)
  } catch {
    // 宿主不支持该事件时只靠页面事件与轮询。
  }
  window.addEventListener('mn:study-set-changed', onWindowEvent)

  const timer = window.setInterval(() => {
    void check()
  }, POLL_INTERVAL)

  return () => {
    window.clearInterval(timer)
    window.removeEventListener('mn:study-set-changed', onWindowEvent)
    unbindHost?.()
  }
}
