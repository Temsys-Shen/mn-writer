/**
 * 嵌入脑图区域时的浮窗状态。
 *
 * 顶栏与侧栏在浮动窗口形态下占据布局栅格，嵌入形态下改成浮窗。
 * 左上角只有一个按钮，点击依次切换：侧栏 → 顶栏 → 关闭。
 * 两块浮窗互斥，任何时候最多一个处于展开状态。
 */

import { useCallback, useEffect, useState } from 'react'

/** 可以展开的浮窗。 */
export type PanelKey = 'topbar' | 'sidebar'

export interface EmbeddedPanels {
  /** 当前展开的浮窗。没有展开时为空。 */
  expanded: PanelKey | null
  /** 依次切换：侧栏 → 顶栏 → 关闭。 */
  cycle: () => void
  /** 展开或折叠指定的浮窗。顶栏里的侧栏开关用这个入口。 */
  toggle: (key: PanelKey) => void
  /** 折叠全部浮窗。 */
  collapseAll: () => void
}

export function useEmbeddedPanels(): EmbeddedPanels {
  const [expanded, setExpanded] = useState<PanelKey | null>(null)

  const cycle = useCallback(() => {
    setExpanded((current) => (current === null ? 'sidebar' : current === 'sidebar' ? 'topbar' : null))
  }, [])

  const toggle = useCallback((key: PanelKey) => {
    setExpanded((current) => (current === key ? null : key))
  }, [])

  const collapseAll = useCallback(() => {
    setExpanded(null)
  }, [])

  // 切换形态时收起浮窗，避免浮窗状态留在另一种形态上。
  useEffect(() => {
    const onModeChange = () => collapseAll()
    window.addEventListener('mn-writer:surface-change', onModeChange)
    return () => window.removeEventListener('mn-writer:surface-change', onModeChange)
  }, [collapseAll])

  return { expanded, cycle, toggle, collapseAll }
}
