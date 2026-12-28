/**
 * 嵌入脑图区时的按键处理。
 *
 * 嵌入视图盖在脑图上方，脑图在按住空格时会平移画面，
 * 页面因此收不到空格。宿主一侧已经把脑图的交互关掉，
 * 并把键盘焦点交给嵌入视图，按键不再落到脑图上。
 *
 * 页面这一侧只做一件事：焦点不在正文与控件上时，
 * 不让空格与方向键滚动页面。
 * 这些按键在页面上没有别的用途，拦下不影响输入。
 */

import { useEffect } from 'react'

/** 可以接收文字输入的元素。 */
const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

/** 会自己处理按键的控件。 */
const INTERACTIVE_TAGS = new Set(['BUTTON', 'A', 'SUMMARY'])

/** 在页面上没有用途的按键。 */
const SCROLL_KEYS = new Set([' ', 'Spacebar', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (EDITABLE_TAGS.has(target.tagName)) return true
  if (target.isContentEditable) return true
  return Boolean(target.closest('[contenteditable="true"]'))
}

function isInteractive(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (INTERACTIVE_TAGS.has(target.tagName)) return true
  return Boolean(target.closest('button, a, [role="button"], [role="tab"]'))
}

/** 嵌入形态下不让按键滚动页面。 */
export function useEmbeddedKeyboard(active: boolean): void {
  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!SCROLL_KEYS.has(event.key)) return
      // 正文与控件自己要用这些按键，不能拦。
      if (isEditable(event.target) || isInteractive(event.target)) return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  }, [active])
}
