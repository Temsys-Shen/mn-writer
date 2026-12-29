import { useEditorState, type Editor } from '@tiptap/react'
import {
  AppWindow,
  CopyPlus,
  Focus,
  GalleryVerticalEnd,
  LayoutPanelLeft,
  ListCollapse,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CardViewMode } from '../lib/cardView'
import { collectDocumentStats } from '../lib/documentStats'
import { formatCombo, getShortcut, subscribeShortcuts } from '../lib/shortcuts'
import { ExportMenu } from './TopBarExportMenu'
import { TopBarFan } from './TopBarFan'
import { TopBarMoreMenu } from './TopBarMoreMenu'

interface TopBarProps {
  title: string
  onTitleChange: (title: string) => void
  /** 是否有当前文稿。没有文稿时标题不可编辑。 */
  hasDocument: boolean
  saveState: 'saved' | 'saving' | 'idle' | 'error'
  editor: Editor | null
  cardView: CardViewMode
  hasCards: boolean
  sidebarOpen: boolean
  onToggleSidebar: () => void
  onOpenPicker: () => void
  onToggleFocus: () => void
  onToggleCardView: () => void
  onOpenSettings: () => void
  onCopyMarkdown: () => void
  onDownloadMarkdown: () => void
  onDownloadJson: () => void
  onImportJson: (file: File) => void
  onOpenStats: () => void
  /** 界面形态与切换方式。 */
  surface: {
    mode: 'floating' | 'embedded'
    available: boolean
    toggle: () => void
  }
  refreshing: boolean
  onRefreshCards: () => void
  /** 嵌入脑图区时收起操作按钮，改用扇形菜单。 */
  compact?: boolean
}

/** 快捷键提示随设置面板里的绑定一起变。 */
function useShortcutHints(): { insert: string; focus: string } {
  const [hints, setHints] = useState(() => ({
    insert: formatCombo(getShortcut('insertCard')),
    focus: formatCombo(getShortcut('focusMode')),
  }))
  useEffect(
    () =>
      subscribeShortcuts(() => {
        setHints({
          insert: formatCombo(getShortcut('insertCard')),
          focus: formatCombo(getShortcut('focusMode')),
        })
      }),
    [],
  )
  return hints
}

export function TopBar({
  title,
  onTitleChange,
  hasDocument,
  saveState,
  editor,
  cardView,
  hasCards,
  sidebarOpen,
  onToggleSidebar,
  onOpenPicker,
  onToggleFocus,
  onToggleCardView,
  onOpenSettings,
  onCopyMarkdown,
  onDownloadMarkdown,
  onDownloadJson,
  onImportJson,
  onOpenStats,
  surface,
  refreshing,
  onRefreshCards,
  compact = false,
}: TopBarProps) {
  const [exportOpen, setExportOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const shortcuts = useShortcutHints()
  const moreRef = useRef<HTMLDivElement>(null)
  const wordCount =
    useEditorState({
      editor,
      selector: ({ editor: current }) => {
        if (!current || current.isDestroyed || !current.state?.schema) return 0
        return collectDocumentStats(current.getJSON()).words
      },
    }) ?? 0

  useEffect(() => {
    if (!moreOpen) return
    const close = (event: PointerEvent) => {
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [moreOpen])

  return (
    <header className="topbar">
      {!compact && (
        <button
          type="button"
          className="mn-icon-button topbar-icon"
          onClick={onToggleSidebar}
          title={sidebarOpen ? '收起侧栏' : '展开侧栏'}
          aria-label={sidebarOpen ? '收起侧栏' : '展开侧栏'}
          aria-expanded={sidebarOpen}
        >
          {sidebarOpen ? (
            <PanelLeftClose size={18} strokeWidth={1.8} />
          ) : (
            <PanelLeftOpen size={18} strokeWidth={1.8} />
          )}
        </button>
      )}

      <div className="topbar-title">
        <div className="doc-title-row">
          <input
            className="doc-title"
            value={title}
            onChange={(event) => onTitleChange(event.target.value)}
            disabled={!hasDocument}
            aria-label="文稿标题"
            spellCheck={false}
          />
        </div>
        <div className="doc-meta">
          <span className={`save-dot is-${saveState}`} />
          <span>
            {saveState === 'saving'
              ? '保存中'
              : saveState === 'error'
                ? '本地保存失败'
                : '已保存'}
          </span>
          <span className="meta-sep">·</span>
          <button
            type="button"
            className="meta-button"
            onClick={onOpenStats}
            title="查看文稿统计"
            aria-label={`字数 ${wordCount.toLocaleString('zh-CN')}，查看文稿统计`}
          >
            {wordCount.toLocaleString('zh-CN')} 字
          </button>
        </div>
      </div>

      {compact ? (
        <TopBarFan
          cardView={cardView}
          hasCards={hasCards}
          refreshing={refreshing}
          canSwitchSurface={surface.available}
          onInsertCard={onOpenPicker}
          onRefreshCards={onRefreshCards}
          onToggleCardView={onToggleCardView}
          onOpenSettings={onOpenSettings}
          onToggleFocus={onToggleFocus}
          onToggleSurface={surface.toggle}
          onCopyMarkdown={onCopyMarkdown}
          onDownloadMarkdown={onDownloadMarkdown}
          onDownloadJson={onDownloadJson}
          onImportJson={onImportJson}
        />
      ) : (
        <div className="topbar-actions">
          <button
            type="button"
            className="mn-button is-primary"
            onClick={onOpenPicker}
            aria-label="插入卡片"
            title={`插入卡片（${shortcuts.insert}）`}
          >
            <CopyPlus size={16} strokeWidth={2} />
            <span className="btn-label">插入卡片</span>
          </button>
          {hasCards && (
            <button
              type="button"
              className={`mn-button doc-refresh${refreshing ? ' is-refreshing' : ''}`}
              onClick={onRefreshCards}
              title="刷新全部卡片内容"
              aria-label="刷新全部卡片内容"
              aria-busy={refreshing}
              disabled={refreshing}
            >
              <RefreshCw size={15} strokeWidth={1.8} />
            </button>
          )}
          <div className="topbar-secondary">
            {hasCards && (
              <button
                type="button"
                className="mn-icon-button topbar-icon"
                onClick={onToggleCardView}
                title={`卡片视图：${cardView === 'compact' ? '简洁' : '完整'}（点击切换）`}
                aria-label={`卡片视图：${cardView === 'compact' ? '简洁' : '完整'}，点击切换`}
              >
                {cardView === 'compact' ? (
                  <ListCollapse size={17} strokeWidth={1.8} />
                ) : (
                  <GalleryVerticalEnd size={17} strokeWidth={1.8} />
                )}
              </button>
            )}
            <button
              type="button"
              className="mn-icon-button topbar-icon"
              onClick={onOpenSettings}
              title="设置"
              aria-label="设置"
            >
              <Settings size={17} strokeWidth={1.8} />
            </button>
            {surface.available && (
              <button
                type="button"
                className="mn-icon-button topbar-icon"
                onClick={surface.toggle}
                title={surface.mode === 'embedded' ? '回到浮动窗口' : '嵌入脑图区域'}
                aria-label={surface.mode === 'embedded' ? '回到浮动窗口' : '嵌入脑图区域'}
                aria-pressed={surface.mode === 'embedded'}
              >
                {surface.mode === 'embedded' ? (
                  <AppWindow size={17} strokeWidth={1.8} />
                ) : (
                  <LayoutPanelLeft size={17} strokeWidth={1.8} />
                )}
              </button>
            )}
            <button
              type="button"
              className="mn-icon-button topbar-icon"
              onClick={onToggleFocus}
              title={`进入专注（${shortcuts.focus}）`}
              aria-label="进入专注"
            >
              <Focus size={17} strokeWidth={1.8} />
            </button>
            <ExportMenu
              open={exportOpen}
              onToggle={() => setExportOpen((value) => !value)}
              onCopyMarkdown={() => {
                onCopyMarkdown()
                setExportOpen(false)
              }}
              onDownloadMarkdown={() => {
                onDownloadMarkdown()
                setExportOpen(false)
              }}
              onDownloadJson={() => {
                onDownloadJson()
                setExportOpen(false)
              }}
              onImportJson={onImportJson}
            />
          </div>
          <div className="topbar-more" ref={moreRef}>
            <button
              type="button"
              className="mn-icon-button topbar-icon"
              onClick={() => setMoreOpen((value) => !value)}
              title="更多操作"
              aria-label="更多操作"
              aria-expanded={moreOpen}
            >
              <MoreHorizontal size={18} strokeWidth={1.8} />
            </button>
            {moreOpen && (
              <div className="export-menu topbar-more-menu" role="menu">
                <TopBarMoreMenu
                  cardView={cardView}
                  hasCards={hasCards}
                  onToggleCardView={() => {
                    onToggleCardView()
                    setMoreOpen(false)
                  }}
                  onOpenSettings={() => {
                    onOpenSettings()
                    setMoreOpen(false)
                  }}
                  onToggleFocus={() => {
                    onToggleFocus()
                    setMoreOpen(false)
                  }}
                  onCopyMarkdown={() => {
                    onCopyMarkdown()
                    setMoreOpen(false)
                  }}
                  onDownloadMarkdown={() => {
                    onDownloadMarkdown()
                    setMoreOpen(false)
                  }}
                  onDownloadJson={() => {
                    onDownloadJson()
                    setMoreOpen(false)
                  }}
                  onImportJson={onImportJson}
                />
              </div>
            )}
          </div>
        </div>
  
      )}
    </header>
  )
}
