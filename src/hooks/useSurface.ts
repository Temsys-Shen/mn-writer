/**
 * 界面形态的接入。
 *
 * 浮动窗口与脑图区视图共用同一份页面代码，
 * 形态切换只影响布局与宿主的可见性。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  bindSurfaceEvents,
  currentSurfaceMode,
  enterEmbedded,
  surfaceResolved,
  exitEmbedded,
  onModeChange,
  readEmbedState,
  type SurfaceMode,
  type SurfaceResult,
} from '../mn/embed'

export interface SurfaceControl {
  mode: SurfaceMode
  /** 形态是否已经确定。没有确定之前不渲染具体布局。 */
  ready: boolean
  /** 脑图区是否可用。 */
  available: boolean
  toggle: () => void
}

/**
 * 形态切换失败的原因。
 *
 * 原生层给的是代号，界面这边翻成人话。
 * 脑图区不存在是最常见的一种，其余情况都说明宿主没能开出视图。
 */
function surfaceFailureText(result: SurfaceResult): string {
  switch (result.reason) {
    case 'context':
      return '找不到当前学习集'
    case 'map':
      return '当前没有脑图区域'
    case 'html':
      return '嵌入页面缺失'
    case 'attach':
      return '视图没能挂到脑图区'
    case 'load':
      return '嵌入页面没能载入'
    default:
      return '切换失败'
  }
}

/**
 * 界面形态的接入。
 *
 * `beforeSwitch` 在切换之前执行。切换会打开另一份页面，
 * 那份页面从存储读数据，因此切换前要先把本侧没写盘的内容写盘。
 */
export function useSurface(
  beforeSwitch?: () => void | Promise<void>,
  onFailure?: (message: string) => void,
): SurfaceControl {
  const [mode, setMode] = useState<SurfaceMode>(() => currentSurfaceMode())
  const [ready, setReady] = useState(() => surfaceResolved())
  const readyRef = useRef(ready)
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    const unsubscribe = onModeChange((next) => {
      setMode(next)
      setReady(true)
    })
    // 形态在宿主那里已经确定，事件到达即可渲染布局。
    const unbind = bindSurfaceEvents()

    // 脑图区随学习集的打开与关闭而存在，可用性需要定期复查。
    let checking = false
    const check = () => {
      // 上一轮还没有结果时不再发新的请求。
      if (checking) return
      checking = true
      void readEmbedState()
        .then((state) => {
          setMode(state.mode)
          setReady(true)
          // 脑图区视图是否已建立，与脑图区本身是否存在是两件事。
          // 按钮在脑图区存在时就要显示，切换时才去建立视图。
          setAvailable(state.available)
        })
        .finally(() => {
          checking = false
        })
    }
    check()
    // 形态与可用性由宿主事件推来，
    // 轮询只在事件迟迟不到时兜一次。
    // 嵌入形态下一次轮询就是一次协议跳转，
    // 跳转会打断页面当前的脚本执行，界面因此卡顿。
    let pollCount = 0
    const timer = window.setInterval(() => {
      pollCount += 1
      // 前几次快速复查形态，之后放到很长的间隔。
      if (pollCount <= 5) {
        check()
        return
      }
      if (pollCount % 30 === 0) check()
    }, 2000)
    // 形态未定时加快复查。视图刚建立时可能错过形态事件，
    // 这里用轮询兜住，等到宿主给出确切的形态再渲染布局。
    let pendingPolls = 0
    const pendingTimer = window.setInterval(() => {
      if (readyRef.current) return
      pendingPolls += 1
      if (pendingPolls > 6) return
      check()
    }, 400)

    return () => {
      unsubscribe()
      unbind()
      window.clearInterval(timer)
      window.clearInterval(pendingTimer)
    }
  }, [])

  // 嵌入形态下页面内的捏合手势在页面内消化，不再交给宿主。
  useEffect(() => {
    if (mode !== 'embedded') return
    const block = (event: Event) => event.preventDefault()
    document.addEventListener('gesturestart', block)
    document.addEventListener('gesturechange', block)
    document.addEventListener('gestureend', block)
    return () => {
      document.removeEventListener('gesturestart', block)
      document.removeEventListener('gesturechange', block)
      document.removeEventListener('gestureend', block)
    }
  }, [mode])

  // 形态标记写到根元素，样式据此区分浮动窗口与脑图区视图。
  // 形态会随切换变化，所以标记要跟着 mode 更新。
  useEffect(() => {
    document.documentElement.dataset.surface = mode
  }, [mode])

  // 就绪标记跟着 state 走，供轮询回调读取。
  useEffect(() => {
    readyRef.current = ready
  }, [ready])

  const toggle = useCallback(() => {
    // 另一份页面启动时从存储读数据，
    // 本侧没写盘的内容会丢，因此等写盘结束再切换。
    void Promise.resolve(beforeSwitch?.()).then(async () => {
      const result =
        currentSurfaceMode() === 'embedded' ? await exitEmbedded() : await enterEmbedded()
      // 切换失败时把原因说出来。
      // 静默失败会让人以为快捷键坏了，其实只是脑图区不在。
      if (!result.ok) onFailure?.(surfaceFailureText(result))
    })
  }, [beforeSwitch, onFailure])

  return { mode, ready, available, toggle }
}
