/**
 * MN Writer 快捷键。
 *
 * 插件只在 macOS 与 iPadOS 上运行，修饰键统一用 ⌘。
 * 组合键由设置面板决定，这里按当前绑定分发。
 */

import { useEffect } from 'react'
import { getShortcuts, isShortcutRecording, matchesCombo, type ShortcutId } from '../lib/shortcuts'

interface WriterShortcutsOptions {
  pickerOpen: boolean
  focusMode: boolean
  /** 面板打开时暂停全局快捷键。 */
  suspended: boolean
  onOpenPicker: () => void
  onToggleFocus: () => void
  /** 切换浮动窗口与脑图区域。 */
  onToggleSurface: () => void
  onSave: () => void
  /** 打开设置面板。 */
  onOpenSettings: () => void
}

/** 快捷键触发的操作。 */
type ShortcutAction = Extract<ShortcutId, 'insertCard' | 'save' | 'focusMode' | 'toggleSurface' | 'openSettings'>

export function useWriterShortcuts({
  pickerOpen,
  focusMode,
  suspended,
  onOpenPicker,
  onToggleFocus,
  onToggleSurface,
  onSave,
  onOpenSettings,
}: WriterShortcutsOptions): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // 录制快捷键时按键全部交给设置面板。
      if (isShortcutRecording()) return
      // 设置面板打开时，全局快捷键先让路。
      if (suspended) return
      if (event.target instanceof Element && event.target.closest('dialog[open]')) return

      const shortcuts = getShortcuts()
      const actions: Record<ShortcutAction, () => void> = {
        insertCard: onOpenPicker,
        save: onSave,
        focusMode: onToggleFocus,
        toggleSurface: onToggleSurface,
        openSettings: onOpenSettings,
      }

      for (const [id, action] of Object.entries(actions) as [ShortcutAction, () => void][]) {
        if (!matchesCombo(event, shortcuts[id])) continue
        event.preventDefault()
        action()
        return
      }

      if (event.key === 'Escape' && !pickerOpen && focusMode) onToggleFocus()
    }
    // 捕获阶段注册：嵌入脑图区时按键拦截层排在后面，快捷键先拿到按键。
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [
    focusMode,
    onOpenPicker,
    onOpenSettings,
    onSave,
    onToggleFocus,
    onToggleSurface,
    pickerOpen,
    suspended,
  ])
}
