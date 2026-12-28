/**
 * 嵌入脑图区域时的浮窗层。
 *
 * 顶栏与侧栏从布局栅格里拿出来，浮在正文之上。
 * 左上角只有一个按钮，点击依次切换：侧栏 → 顶栏 → 关闭。
 * 两块浮窗互斥，任何时候最多一个处于展开状态。
 */

import type { ReactNode } from 'react'
import { PanelRight, PanelTop, X } from 'lucide-react'
import type { PanelKey } from '../hooks/useEmbeddedPanels'

interface EmbeddedPanelsProps {
  /** 当前展开的浮窗。 */
  expanded: PanelKey | null
  /** 依次切换侧栏、顶栏与关闭。 */
  onCycle: () => void
  /** 顶栏内容。 */
  topbar: ReactNode
  /** 侧栏内容。 */
  sidebar: ReactNode
}

export function EmbeddedPanels({ expanded, onCycle, topbar, sidebar }: EmbeddedPanelsProps) {
  // 图标提示下一次点击的结果：展开侧栏 → 展开顶栏 → 关闭。
  const Icon = expanded === null ? PanelRight : expanded === 'sidebar' ? PanelTop : X
  const hint =
    expanded === null ? '展开侧栏' : expanded === 'sidebar' ? '展开顶栏' : '关闭浮窗'

  return (
    <div className="embedded-layer">
      <div
        className="embedded-panel is-topbar"
        hidden={expanded !== 'topbar'}
      >
        {topbar}
      </div>

      <div
        className="embedded-panel is-sidebar"
        hidden={expanded !== 'sidebar'}
      >
        {sidebar}
      </div>

      <button
        type="button"
        className="embedded-toggle"
        onClick={onCycle}
        title={hint}
        aria-label={hint}
      >
        <Icon size={18} strokeWidth={1.8} />
      </button>
    </div>
  )
}
