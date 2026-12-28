/**
 * 标签选择浮层。
 *
 * 由标签右下角带加号的 TagPlus 图标唤起。
 * 顶部输入框用于新建标签，下方列出已有的标签供点选切换。
 */

import { TagPlus, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

interface TagPickerProps {
  /** 浮层锚点，用来决定展开位置。 */
  anchor: HTMLElement | null
  /** 文稿已有的标签。 */
  current: string[]
  /** 全部可用的标签。 */
  available: string[]
  /** 新建或切换标签。 */
  onToggle: (tag: string) => void
  /** 关闭浮层。 */
  onClose: () => void
}

export function TagPicker({ anchor, current, available, onToggle, onClose }: TagPickerProps) {
  const [draft, setDraft] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [onClose])

  // 浮层贴着锚点展开，靠近窗口边缘时向内收。
  const position = useMemo(() => {
    if (!anchor) return { left: 12, top: 12 }
    const rect = anchor.getBoundingClientRect()
    const width = 236
    const left = Math.min(Math.max(12, rect.left), window.innerWidth - width - 12)
    const top = Math.min(rect.bottom + 6, window.innerHeight - 240)
    return { left, top }
  }, [anchor])

  const candidates = useMemo(() => {
    const seen = new Set(current)
    return available.filter((tag) => {
      if (seen.has(tag)) return false
      seen.add(tag)
      return true
    })
  }, [available, current])

  const submit = () => {
    const trimmed = draft.trim()
    if (!trimmed) return
    onToggle(trimmed)
    setDraft('')
  }

  return (
    <div className="tag-picker" ref={rootRef} style={{ left: position.left, top: position.top }}>
      <div className="tag-picker-head">
        <span className="tag-picker-title">
          <TagPlus size={13} strokeWidth={2} />
          文稿标签
        </span>
        <button type="button" className="tag-picker-close" onClick={onClose} aria-label="关闭标签面板">
          <X size={13} strokeWidth={2.2} />
        </button>
      </div>

      <input
        ref={inputRef}
        className="tag-picker-input"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            submit()
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            onClose()
          }
        }}
        placeholder="新建标签，回车确认"
        aria-label="新建标签"
      />

      {candidates.length > 0 && (
        <>
          <span className="tag-picker-label">已有标签</span>
          <div className="tag-picker-candidates">
            {candidates.map((tag) => (
              <button
                key={tag}
                type="button"
                className="tag-picker-chip"
                onClick={() => onToggle(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        </>
      )}

      {current.length > 0 && (
        <>
          <span className="tag-picker-label">本篇已有</span>
          <div className="tag-picker-candidates">
            {current.map((tag) => (
              <button
                key={tag}
                type="button"
                className="tag-picker-chip is-current"
                onClick={() => onToggle(tag)}
                title={`点击移除标签「${tag}」`}
              >
                {tag}
                <X size={10} strokeWidth={2.4} />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
