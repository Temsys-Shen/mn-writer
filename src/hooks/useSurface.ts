/**
 * 界面形态的接入。
 *
 * 浮动窗口与脑图区视图共用同一份页面代码，
 * 形态切换只影响布局与宿主的可见性。
 */

import { useCallback, useEffect, useState } from 'react'
import {
  bindSurfaceEvents,
  currentSurfaceMode,
  enterEmbedded,
  exitEmbedded,
  onModeChange,
  readEmbedState,
  type SurfaceMode,
} from '../mn/embed'

export interface SurfaceControl {
  mode: SurfaceMode
  /** 脑图区是否可用。 */
  available: boolean
  toggle: () => void
}

export function useSurface(): SurfaceControl {
  const [mode, setMode] = useState<SurfaceMode>(() => currentSurfaceMode())
  const [available, setAvailable] = useState(false)

  useEffect(() => {
    const unsubscribe = onModeChange(setMode)
    const unbind = bindSurfaceEvents()
    // 形态标记写到根元素，样式据此区分浮动窗口与脑图区视图。
    document.documentElement.dataset.surface = currentSurfaceMode()

    // 脑图区随学习集的打开与关闭而存在，可用性需要定期复查。
    const check = () => {
      void readEmbedState().then((state) => {
        setMode(state.mode)
        // 脑图区视图是否已建立，与脑图区本身是否存在是两件事。
        // 按钮在脑图区存在时就要显示，切换时才去建立视图。
        setAvailable(state.available)
      })
    }
    check()
    const timer = window.setInterval(check, 2000)

    return () => {
      unsubscribe()
      unbind()
      window.clearInterval(timer)
    }
  }, [])

  const toggle = useCallback(() => {
    if (currentSurfaceMode() === 'embedded') {
      void exitEmbedded()
      return
    }
    void enterEmbedded()
  }, [])

  return { mode, available, toggle }
}