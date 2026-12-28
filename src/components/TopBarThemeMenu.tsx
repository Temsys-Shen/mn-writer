/**
 * 顶栏的主题菜单。
 *
 * 三种主题各自带一个官方图标，当前选中项在右侧打勾。
 */

import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ThemeMode } from '../lib/storage'

const THEME_ICON = {
  light: Sun,
  dark: Moon,
  system: Monitor,
}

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

interface ThemeMenuProps {
  theme: ThemeMode
  open: boolean
  onToggle: () => void
  onChange: (theme: ThemeMode) => void
}

export function ThemeMenu({ theme, open, onToggle, onChange }: ThemeMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const ThemeIcon = THEME_ICON[theme]

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onToggle()
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open, onToggle])

  return (
    <div className="theme-wrap" ref={rootRef}>
      <button
        type="button"
        className="mn-icon-button topbar-icon"
        onClick={onToggle}
        title={`主题：${THEME_LABEL[theme]}`}
        aria-expanded={open}
      >
        <ThemeIcon size={17} strokeWidth={1.8} />
      </button>
      {open && (
        <div className="export-menu theme-menu" role="menu">
          {THEME_OPTIONS.map((option) => (
            <button
              type="button"
              role="menuitemradio"
              aria-checked={theme === option.value}
              key={option.value}
              onClick={() => onChange(option.value)}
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
        </div>
      )}
    </div>
  )
}
