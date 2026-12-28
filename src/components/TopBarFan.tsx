/**
 * 顶栏的扇形操作菜单。
 *
 * 嵌入脑图区时顶栏宽度有限，操作按钮若全部平铺会挤压标题。
 * 操作收进触发按钮，展开为锚定在触发器下方的文字菜单。
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AppWindow,
  CopyPlus,
  Download,
  FileJson,
  FileText,
  Focus,
  GalleryVerticalEnd,
  ListCollapse,
  Monitor,
  Moon,
  MoreHorizontal,
  RefreshCw,
  Share,
  Sun,
  Upload,
} from 'lucide-react'
import type { CardViewMode } from '../lib/cardView'
import type { ThemeMode } from '../lib/storage'

interface TopBarFanProps {
  theme: ThemeMode
  cardView: CardViewMode
  hasCards: boolean
  refreshing: boolean
  /** 宿主支持切换形态时才给出切换入口。 */
  canSwitchSurface: boolean
  onInsertCard: () => void
  onRefreshCards: () => void
  onToggleCardView: () => void
  onThemeChange: (theme: ThemeMode) => void
  onToggleFocus: () => void
  onToggleSurface: () => void
  onCopyMarkdown: () => void
  onDownloadMarkdown: () => void
  onDownloadJson: () => void
  onImportJson: (file: File) => void
}

const THEME_NEXT: Record<ThemeMode, ThemeMode> = {
  light: 'dark',
  dark: 'system',
  system: 'light',
}

const THEME_ICON = { light: Sun, dark: Moon, system: Monitor }

const THEME_LABEL: Record<ThemeMode, string> = {
  light: '浅色',
  dark: '深色',
  system: '跟随系统',
}

interface FanItem {
  key: string
  /** 完整名称，用在悬停提示与无障碍标签上。 */
  label: string
  /** 贴在图标外侧的短文字。 */
  short: string
  icon: ReactNode
  onSelect: () => void
}

export function TopBarFan({
  theme,
  cardView,
  hasCards,
  refreshing,
  canSwitchSurface,
  onInsertCard,
  onRefreshCards,
  onToggleCardView,
  onThemeChange,
  onToggleFocus,
  onToggleSurface,
  onCopyMarkdown,
  onDownloadMarkdown,
  onDownloadJson,
  onImportJson,
}: TopBarFanProps) {
  const [open, setOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open && !exportOpen) return
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
        setExportOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        setExportOpen(false)
      }
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, exportOpen])

  const items: FanItem[] = [
    {
      key: 'insert',
      label: '插入卡片',
      short: '插入卡片',
      icon: <CopyPlus size={16} strokeWidth={2} />,
      onSelect: onInsertCard,
    },
  ]
  if (hasCards) {
    items.push(
      {
        key: 'refresh',
        label: refreshing ? '正在刷新卡片' : '刷新卡片内容',
        short: '刷新卡片',
        icon: <RefreshCw size={16} strokeWidth={1.8} />,
        onSelect: onRefreshCards,
      },
      {
        key: 'card-view',
        label: `卡片视图：${cardView === 'compact' ? '简洁' : '完整'}`,
        short: '卡片视图',
        icon:
          cardView === 'compact' ? (
            <ListCollapse size={16} strokeWidth={1.8} />
          ) : (
            <GalleryVerticalEnd size={16} strokeWidth={1.8} />
          ),
        onSelect: onToggleCardView,
      },
    )
  }
  items.push(
    {
      key: 'theme',
      label: `主题：${THEME_LABEL[theme]}，点击切换`,
      short: '主题',
      icon: (() => {
        const ThemeIcon = THEME_ICON[theme]
        return <ThemeIcon size={16} strokeWidth={1.8} />
      })(),
      onSelect: () => onThemeChange(THEME_NEXT[theme]),
    },
    {
      key: 'focus',
      label: '进入专注',
      short: '专注',
      icon: <Focus size={16} strokeWidth={1.8} />,
      onSelect: onToggleFocus,
    },
  )
  if (canSwitchSurface) {
    items.push({
      key: 'surface',
      label: '回到浮动窗口',
      short: '浮动窗口',
      icon: <AppWindow size={16} strokeWidth={1.8} />,
      onSelect: onToggleSurface,
    })
  }
  items.push({
      key: 'export',
      label: '导出与备份',
      short: '导出',
      icon: <Share size={16} strokeWidth={1.8} />,
      onSelect: () => setExportOpen((value) => !value),
  })

  return (
    <div className="topbar-fan" ref={rootRef}>
      <button
        type="button"
        className="mn-icon-button topbar-icon fan-trigger"
        onClick={() => {
          setOpen((value) => !value)
          setExportOpen(false)
        }}
        aria-label="操作"
        aria-expanded={open}
        title="操作"
      >
        <MoreHorizontal size={18} strokeWidth={1.8} />
      </button>

      {open && (
        <div className="fan-menu" role="menu">
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className={`fan-item${item.key === 'export' && exportOpen ? ' is-active' : ''}`}
              title={item.label}
              aria-label={item.label}
              onClick={() => {
                if (item.key === 'export') {
                  setExportOpen((value) => !value)
                  return
                }
                item.onSelect()
                setOpen(false)
                setExportOpen(false)
              }}
            >
              <span className="fan-item-icon">{item.icon}</span>
              <span>{item.short}</span>
            </button>
          ))}
        </div>
      )}

      {open && exportOpen && (
        <div className="fan-export" role="menu">
          <button type="button" role="menuitem" onClick={() => { onCopyMarkdown(); setOpen(false); setExportOpen(false) }}>
            <FileText size={15} /> 复制 Markdown
          </button>
          <button type="button" role="menuitem" onClick={() => { onDownloadMarkdown(); setOpen(false); setExportOpen(false) }}>
            <Download size={15} /> 下载 Markdown
          </button>
          <button type="button" role="menuitem" onClick={() => { onDownloadJson(); setOpen(false); setExportOpen(false) }}>
            <FileJson size={15} /> 下载 JSON 备份
          </button>
          <button type="button" role="menuitem" onClick={() => { fileRef.current?.click(); setOpen(false); setExportOpen(false) }}>
            <Upload size={15} /> 从 JSON 恢复
          </button>
        </div>
      )}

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
    </div>
  )
}
