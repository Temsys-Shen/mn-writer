/**
 * 设置面板。
 *
 * 面板是二维的：左边是分类，右边是内容。
 * 设置项变多时新开一个分类，内容区不会因此变长，
 * 作者也不必一路往下滚。
 *
 * 分类是数据，不是分支：加一项设置时添一条分类记录即可。
 */

import {
  Check,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ThemeMode } from '../lib/storage'
import {
  comboFromEvent,
  findConflict,
  formatCombo,
  getShortcuts,
  isCustomized,
  resetShortcuts,
  setShortcut,
  setShortcutRecording,
  subscribeShortcuts,
  SHORTCUT_DEFINITIONS,
  type KeyCombo,
  type ShortcutId,
} from '../lib/shortcuts'

const THEME_OPTIONS: { value: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { value: 'system', label: '跟随系统', Icon: Monitor },
  { value: 'light', label: '浅色', Icon: Sun },
  { value: 'dark', label: '深色', Icon: Moon },
]

interface SettingsPanelProps {
  open: boolean
  theme: ThemeMode
  onThemeChange: (theme: ThemeMode) => void
  onClose: () => void
}

/**
 * 快捷键录制按钮。
 *
 * 点击进入录制，随后的一次按键成为新的组合键。
 * Esc 取消录制，delete 清除绑定。
 * 插件只在 macOS 与 iPadOS 上运行，绑定一律带 ⌘ 修饰键，
 * 免得普通打字误触发操作。
 */
function ShortcutRecorder({
  value,
  onChange,
}: {
  value: KeyCombo | null
  onChange: (combo: KeyCombo | null) => void
}) {
  const [recording, setRecording] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!recording) return
    setShortcutRecording(true)
    const onKeyDown = (event: KeyboardEvent) => {
      // 录制期间所有按键都交给面板处理，全局快捷键先让路。
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') {
        setRecording(false)
        setHint(null)
        return
      }
      if (event.key === 'Backspace' || event.key === 'Delete') {
        onChange(null)
        setRecording(false)
        setHint(null)
        return
      }
      const combo = comboFromEvent(event)
      if (!combo) return
      if (!combo.meta) {
        setHint('需要 ⌘')
        return
      }
      onChange(combo)
      setRecording(false)
      setHint(null)
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true })
      setShortcutRecording(false)
    }
  }, [onChange, recording])

  useEffect(() => {
    if (!recording) return
    buttonRef.current?.focus()
  }, [recording])

  return (
    <span className="shortcut-cell">
      <button
        ref={buttonRef}
        type="button"
        className={`shortcut-key${recording ? ' is-recording' : ''}`}
        onClick={() => {
          setHint(null)
          setRecording((current) => !current)
        }}
        aria-label={recording ? '按下新的组合键' : `修改快捷键，当前为 ${formatCombo(value)}`}
      >
        {recording ? '按下组合键' : formatCombo(value)}
      </button>
      {hint && <span className="shortcut-hint">{hint}</span>}
    </span>
  )
}

/** 一个分类。 */
interface SettingsCategory {
  id: string
  /** 分类名，显示在左边的导航里。 */
  label: string
  Icon: LucideIcon
  /** 分类的内容。 */
  render: () => React.ReactNode
}

export function SettingsPanel({ open, theme, onThemeChange, onClose }: SettingsPanelProps) {
  const [shortcuts, setShortcuts] = useState(getShortcuts)
  const [conflict, setConflict] = useState<{ id: ShortcutId; with: string } | null>(null)
  const [active, setActive] = useState('appearance')

  // 另一侧改了绑定时，本侧跟着刷新。
  useEffect(
    () =>
      subscribeShortcuts(() => {
        setShortcuts(getShortcuts())
        setConflict(null)
      }),
    [],
  )

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, open])

  const applyShortcut = useCallback(
    (id: ShortcutId, combo: KeyCombo | null) => {
      const next = { ...shortcuts, [id]: combo }
      setShortcuts(next)
      setShortcut(id, combo)
      if (!combo) {
        setConflict(null)
        return
      }
      const clash = findConflict(next, id, combo)
      setConflict(clash ? { id, with: clash.label } : null)
    },
    [shortcuts],
  )

  const customized = useMemo(
    () => SHORTCUT_DEFINITIONS.some((definition) => isCustomized(definition.id, shortcuts[definition.id])),
    [shortcuts],
  )

  const categories: readonly SettingsCategory[] = [
    {
      id: 'appearance',
      label: '外观',
      Icon: Palette,
      render: () => (
        <div className="settings-theme-grid" role="radiogroup" aria-label="主题">
          {THEME_OPTIONS.map((option) => (
            <button
              type="button"
              role="radio"
              aria-checked={theme === option.value}
              key={option.value}
              className={`settings-theme${theme === option.value ? ' is-active' : ''}`}
              onClick={() => onThemeChange(option.value)}
            >
              <option.Icon size={16} strokeWidth={1.8} />
              <span>{option.label}</span>
              {theme === option.value && (
                <span className="menu-check">
                  <Check size={13} strokeWidth={2.4} />
                </span>
              )}
            </button>
          ))}
        </div>
      ),
    },
    {
      id: 'shortcuts',
      label: '快捷键',
      Icon: Keyboard,
      render: () => (
        <>
          <div className="settings-shortcut-grid">
            {SHORTCUT_DEFINITIONS.map((definition) => {
              const combo = shortcuts[definition.id]
              const clash = conflict && conflict.id === definition.id ? conflict.with : null
              return (
                <div className="settings-shortcut-cell" key={definition.id}>
                  <span className="settings-shortcut-label">{definition.label}</span>
                  <ShortcutRecorder
                    value={combo}
                    onChange={(next) => applyShortcut(definition.id, next)}
                  />
                  {clash && <span className="shortcut-hint is-clash">与「{clash}」冲突</span>}
                </div>
              )
            })}
          </div>
          <div className="settings-shortcut-foot">
            <span className="settings-hint">点击组合键重新录制，Esc 取消，delete 清除</span>
            <button
              type="button"
              className="settings-reset"
              onClick={() => {
                resetShortcuts()
                setShortcuts(getShortcuts())
                setConflict(null)
              }}
              disabled={!customized}
            >
              <RotateCcw size={14} strokeWidth={1.8} />
              恢复默认
            </button>
          </div>
        </>
      ),
    },
  ]

  if (!open) return null

  const current = categories.find((category) => category.id === active) ?? categories[0]
  if (!current) return null

  return (
    <div className="settings-overlay" onPointerDown={onClose}>
      <div
        className="settings-panel"
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="settings-head">
          <div className="settings-title">设置</div>
          <button type="button" className="mn-icon-button" onClick={onClose} title="关闭" aria-label="关闭设置">
            <X size={17} strokeWidth={1.8} />
          </button>
        </header>

        <div className="settings-body">
          <nav className="settings-nav" aria-label="设置分类">
            {categories.map((category) => (
              <button
                type="button"
                key={category.id}
                className={`settings-nav-item${category.id === current.id ? ' is-active' : ''}`}
                aria-current={category.id === current.id ? 'page' : undefined}
                onClick={() => setActive(category.id)}
              >
                <category.Icon size={15} strokeWidth={1.8} />
                {category.label}
              </button>
            ))}
          </nav>

          <section className="settings-content">
            <h3 className="settings-content-title">
              <current.Icon size={15} strokeWidth={1.8} />
              {current.label}
            </h3>
            <div className="settings-content-body">{current.render()}</div>
          </section>
        </div>
      </div>
    </div>
  )
}
