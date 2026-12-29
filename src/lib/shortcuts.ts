/**
 * 快捷键设置。
 *
 * 插件只在 macOS 与 iPadOS 上运行，修饰键统一用 ⌘，
 * 不为 Linux 与 Windows 准备 ⌃ 或 Ctrl 的写法。
 */

import { readStoredValue, STORAGE_KEYS, subscribeStorageReload, writeStoredValue } from './storage'

export type ShortcutId = 'insertCard' | 'save' | 'focusMode' | 'toggleSurface' | 'openSettings'

/** 一个按键组合。null 表示没有绑定。 */
export interface KeyCombo {
  /** 归一化后的按键：小写字母、符号或功能键名。 */
  key: string
  meta: boolean
  shift: boolean
  alt: boolean
}

export interface ShortcutDefinition {
  id: ShortcutId
  /** 操作名称。 */
  label: string
  /** 出厂组合。 */
  default: KeyCombo
}

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  {
    id: 'insertCard',
    label: '插入卡片',
    default: { key: 'k', meta: true, shift: false, alt: false },
  },
  {
    id: 'save',
    label: '保存文稿',
    default: { key: 's', meta: true, shift: false, alt: false },
  },
  {
    id: 'focusMode',
    label: '进入专注',
    default: { key: 'f', meta: true, shift: true, alt: false },
  },
  {
    id: 'toggleSurface',
    label: '切换界面形态',
    default: { key: 'i', meta: true, shift: true, alt: false },
  },
  {
    id: 'openSettings',
    label: '打开设置',
    default: { key: ',', meta: true, shift: false, alt: false },
  },
]

export const DEFAULT_SHORTCUTS: Record<ShortcutId, KeyCombo> = SHORTCUT_DEFINITIONS.reduce(
  (map, definition) => {
    map[definition.id] = { ...definition.default }
    return map
  },
  {} as Record<ShortcutId, KeyCombo>,
)

/** 修饰键记号。 */
const MOD = '⌘'
const ALT = '⌥'
const SHIFT = '⇧'

/** 功能键的显示形式。 */
const KEY_SYMBOL: Record<string, string> = {
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  enter: '↵',
  escape: 'esc',
  backspace: '⌫',
  delete: '⌦',
}

/** 把组合键写成人能读的形式。 */
export function formatCombo(combo: KeyCombo | null): string {
  if (!combo) return '未设置'
  const parts: string[] = []
  if (combo.meta) parts.push(MOD)
  if (combo.alt) parts.push(ALT)
  if (combo.shift) parts.push(SHIFT)
  parts.push(KEY_SYMBOL[combo.key] ?? combo.key.toUpperCase())
  return parts.join('')
}

/** 归一化按键名。 */
export function normalizeKey(key: string): string {
  return key.toLowerCase()
}

/** 只有修饰键本身的按下不算组合。 */
function isModifierKey(key: string): boolean {
  return ['meta', 'shift', 'alt', 'control', 'capslock'].includes(normalizeKey(key))
}

/** 从一次按键事件里读出组合。修饰键单独按下时返回 null。 */
export function comboFromEvent(event: KeyboardEvent): KeyCombo | null {
  if (isModifierKey(event.key)) return null
  return {
    key: normalizeKey(event.key),
    meta: event.metaKey,
    shift: event.shiftKey,
    alt: event.altKey,
  }
}

/** 事件是否命中这个组合。 */
export function matchesCombo(event: KeyboardEvent, combo: KeyCombo | null): boolean {
  if (!combo) return false
  if (event.metaKey !== combo.meta) return false
  if (event.shiftKey !== combo.shift) return false
  if (event.altKey !== combo.alt) return false
  return normalizeKey(event.key) === combo.key
}

/** 快捷键表。某一项可以是 null，表示没有绑定。 */
export type ShortcutMap = Record<ShortcutId, KeyCombo | null>

const listeners = new Set<() => void>()
let shortcuts: ShortcutMap | null = null
let recording = false

/** 存储重读以后丢掉缓存，下次读取时取新值。 */
subscribeStorageReload(() => {
  shortcuts = null
  for (const listener of listeners) listener()
})

/** 读取时补齐缺失或损坏的项。 */
function normalizeMap(raw: unknown): ShortcutMap {
  const map = {} as ShortcutMap
  const source = (raw ?? {}) as Record<string, unknown>
  for (const definition of SHORTCUT_DEFINITIONS) {
    if (!(definition.id in source)) {
      map[definition.id] = { ...definition.default }
      continue
    }
    const value = source[definition.id] as Partial<KeyCombo> | null | undefined
    if (value === null) {
      map[definition.id] = null
      continue
    }
    if (
      value &&
      typeof value.key === 'string' &&
      typeof value.meta === 'boolean' &&
      typeof value.shift === 'boolean' &&
      typeof value.alt === 'boolean'
    ) {
      // 与旧版出厂组合相同的绑定随默认值升级；其他组合与显式清空保留。
      if (
        definition.id === 'toggleSurface' &&
        value.key.toLowerCase() === 'e' &&
        value.meta &&
        value.shift &&
        !value.alt
      ) {
        map[definition.id] = { ...definition.default }
        continue
      }
      map[definition.id] = {
        key: value.key.toLowerCase(),
        meta: value.meta,
        shift: value.shift,
        alt: value.alt,
      }
    } else {
      map[definition.id] = { ...definition.default }
    }
  }
  return map
}

function currentMap(): ShortcutMap {
  if (!shortcuts) {
    let raw: unknown
    try {
      const stored = readStoredValue(STORAGE_KEYS.shortcuts)
      raw = stored ? JSON.parse(stored) : null
    } catch {
      raw = null
    }
    shortcuts = normalizeMap(raw)
  }
  return shortcuts
}

/** 读取全部快捷键。 */
export function getShortcuts(): ShortcutMap {
  return currentMap()
}

/** 读取一个操作的快捷键。 */
export function getShortcut(id: ShortcutId): KeyCombo | null {
  return currentMap()[id]
}

/** 设置一个操作的快捷键。传入 null 表示清除绑定。 */
export function setShortcut(id: ShortcutId, combo: KeyCombo | null): void {
  const next = normalizeMap({ ...currentMap(), [id]: combo })
  shortcuts = next
  writeStoredValue(STORAGE_KEYS.shortcuts, JSON.stringify(next))
  for (const listener of listeners) listener()
}

/** 恢复出厂快捷键。 */
export function resetShortcuts(): void {
  const next = normalizeMap(null)
  shortcuts = next
  writeStoredValue(STORAGE_KEYS.shortcuts, JSON.stringify(next))
  for (const listener of listeners) listener()
}

/** 订阅快捷键变化。 */
export function subscribeShortcuts(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 正在录制快捷键时，全局快捷键先让路。 */
export function setShortcutRecording(active: boolean): void {
  recording = active
}

/** 当前是否在录制快捷键。 */
export function isShortcutRecording(): boolean {
  return recording
}

/** 找出与给定组合冲突的操作。 */
export function findConflict(
  map: ShortcutMap,
  id: ShortcutId,
  combo: KeyCombo,
): ShortcutDefinition | null {
  for (const definition of SHORTCUT_DEFINITIONS) {
    if (definition.id === id) continue
    const other = map[definition.id]
    if (!other) continue
    if (
      other.key === combo.key &&
      other.meta === combo.meta &&
      other.shift === combo.shift &&
      other.alt === combo.alt
    ) {
      return definition
    }
  }
  return null
}

/** 组合是否与出厂值不同。 */
export function isCustomized(id: ShortcutId, combo: KeyCombo | null): boolean {
  const base = DEFAULT_SHORTCUTS[id]
  if (!combo) return true
  return (
    base.key !== combo.key ||
    base.meta !== combo.meta ||
    base.shift !== combo.shift ||
    base.alt !== combo.alt
  )
}
