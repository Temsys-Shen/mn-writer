/**
 * 顶栏的“更多操作”菜单。
 *
 * 窄屏下顶栏放不下全部按钮，剩余操作收进这个菜单。
 */

import {
  Check,
  Download,
  FileJson,
  FileText,
  Focus,
  GalleryVerticalEnd,
  ListCollapse,
  Monitor,
  Moon,
  Sun,
  Upload,
} from 'lucide-react'
import { useRef } from 'react'
import type { CardViewMode } from '../lib/cardView'
import type { ThemeMode } from '../lib/storage'

const THEME_LABEL = {
  light: '浅色',
  dark: '深色',
  system: '跟随系统',
}

const THEME_OPTIONS: { value: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { value: 'system', label: THEME_LABEL.system, Icon: Monitor },
  { value: 'light', label: THEME_LABEL.light, Icon: Sun },
  { value: 'dark', label: THEME_LABEL.dark, Icon: Moon },
]

interface TopBarMoreMenuProps {
  theme: ThemeMode
  cardView: CardViewMode
  hasCards: boolean
  onToggleCardView: () => void
  onThemeChange: (theme: ThemeMode) => void
  onToggleFocus: () => void
  onCopyMarkdown: () => void
  onDownloadMarkdown: () => void
  onDownloadJson: () => void
  onImportJson: (file: File) => void
}

export function TopBarMoreMenu({
  theme,
  cardView,
  hasCards,
  onToggleCardView,
  onThemeChange,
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
      <div className="more-section-label">主题</div>
      {THEME_OPTIONS.map((option) => (
        <button
          type="button"
          role="menuitemradio"
          aria-checked={theme === option.value}
          key={option.value}
          onClick={() => onThemeChange(option.value)}
        >
          <option.Icon size={15} />
          {option.label}
          {theme === option.value && (
            <span className="menu-check">
              <Check size={13} strokeWidth={2.4} />
            </span>
          )}
        </button>
      ))}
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
