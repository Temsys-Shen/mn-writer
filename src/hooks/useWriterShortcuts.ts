/**
 * MN Writer快捷键。
 *
 * macOS 使用 ⌘，Windows 使用 Ctrl。
 */

import { useEffect } from 'react'

interface WriterShortcutsOptions {
  pickerOpen: boolean
  focusMode: boolean
  onOpenPicker: () => void
  onToggleFocus: () => void
  /** 切换浮动窗口与脑图区域。 */
  onToggleSurface: () => void
  onSave: () => void
}

export function useWriterShortcuts({
  pickerOpen,
  focusMode,
  onOpenPicker,
  onToggleFocus,
  onToggleSurface,
  onSave,
}: WriterShortcutsOptions): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const modifier = event.metaKey || event.ctrlKey
      if (modifier && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        onOpenPicker()
        return
      }
      if (modifier && !event.altKey && event.key.toLowerCase() === 's') {
        event.preventDefault()
        onSave()
        return
      }
      if (modifier && event.shiftKey && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        onToggleFocus()
        return
      }
      if (modifier && event.shiftKey && event.key.toLowerCase() === 'e') {
        event.preventDefault()
        onToggleSurface()
        return
      }
      if (event.key === 'Escape' && !pickerOpen && focusMode) onToggleFocus()
    }
    // 捕获阶段注册：嵌入脑图区时按键拦截层排在后面，快捷键先拿到按键。
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [focusMode, onOpenPicker, onSave, onToggleFocus, onToggleSurface, pickerOpen])
}
