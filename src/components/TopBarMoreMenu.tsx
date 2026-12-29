/**
 * 顶栏的“更多操作”菜单。
 *
 * 窄屏下顶栏放不下全部按钮，剩余操作收进这个菜单。
 */

import {
  Download,
  FileJson,
  FileText,
  Focus,
  GalleryVerticalEnd,
  ListCollapse,
  Settings,
  Upload,
} from 'lucide-react'
import { useRef } from 'react'
import type { CardViewMode } from '../lib/cardView'

interface TopBarMoreMenuProps {
  cardView: CardViewMode
  hasCards: boolean
  onToggleCardView: () => void
  onOpenSettings: () => void
  onToggleFocus: () => void
  onCopyMarkdown: () => void
  onDownloadMarkdown: () => void
  onDownloadJson: () => void
  onImportJson: (file: File) => void
}

export function TopBarMoreMenu({
  cardView,
  hasCards,
  onToggleCardView,
  onOpenSettings,
  onToggleFocus,
  onCopyMarkdown,
  onDownloadMarkdown,
  onDownloadJson,
  onImportJson,
}: TopBarMoreMenuProps) {
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <>
      {hasCards && (
        <button type="button" role="menuitem" onClick={onToggleCardView}>
          {cardView === 'compact' ? (
            <ListCollapse size={15} />
          ) : (
            <GalleryVerticalEnd size={15} />
          )}
          卡片视图：{cardView === 'compact' ? '简洁' : '完整'}
        </button>
      )}
      <button type="button" role="menuitem" onClick={onOpenSettings}>
        <Settings size={15} strokeWidth={1.8} />
        设置
      </button>
      <div className="mn-card-menu-sep" />
      <button type="button" role="menuitem" onClick={onToggleFocus}>
        <Focus size={15} strokeWidth={1.8} />
        进入专注
      </button>
      <div className="mn-card-menu-sep" />
      <button type="button" role="menuitem" onClick={onCopyMarkdown}>
        <FileText size={15} /> 复制 Markdown
      </button>
      <button type="button" role="menuitem" onClick={onDownloadMarkdown}>
        <Download size={15} /> 下载 Markdown
      </button>
      <button type="button" role="menuitem" onClick={onDownloadJson}>
        <FileJson size={15} /> 下载 JSON 备份
      </button>
      <button type="button" role="menuitem" onClick={() => fileRef.current?.click()}>
        <Upload size={15} /> 从 JSON 恢复
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          if (file) onImportJson(file)
          event.currentTarget.value = ''
        }}
      />
    </>
  )
}
