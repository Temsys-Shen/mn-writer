/**
 * 顶栏的导出菜单。
 *
 * 菜单从分享按钮下方展开，提供 Markdown 与 JSON 两种导出与恢复入口。
 */

import { Download, FileJson, FileText, Share, Upload } from 'lucide-react'
import { useEffect, useRef } from 'react'

interface ExportMenuProps {
  open: boolean
  onToggle: () => void
  onCopyMarkdown: () => void
  onDownloadMarkdown: () => void
  onDownloadJson: () => void
  onImportJson: (file: File) => void
}

export function ExportMenu({
  open,
  onToggle,
  onCopyMarkdown,
  onDownloadMarkdown,
  onDownloadJson,
  onImportJson,
}: ExportMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onToggle()
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open, onToggle])

  return (
    <div className="export-wrap" ref={rootRef}>
      <button
        type="button"
        className="mn-icon-button topbar-icon"
        onClick={onToggle}
        title="导出"
        aria-expanded={open}
      >
        <Share size={17} strokeWidth={1.8} />
      </button>
      {open && (
        <div className="export-menu" role="menu">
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
