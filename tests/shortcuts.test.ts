import assert from 'node:assert/strict'
import {
  comboFromEvent,
  DEFAULT_SHORTCUTS,
  findConflict,
  formatCombo,
  isCustomized,
  matchesCombo,
  SHORTCUT_DEFINITIONS,
  type KeyCombo,
} from '../src/lib/shortcuts'

/** 构造一个键盘事件。 */
function keyEvent(key: string, options: { meta?: boolean; shift?: boolean; alt?: boolean } = {}) {
  return {
    key,
    metaKey: options.meta ?? false,
    shiftKey: options.shift ?? false,
    altKey: options.alt ?? false,
  } as KeyboardEvent
}

const insertCombo: KeyCombo = { key: 'k', meta: true, shift: false, alt: false }

assert.equal(formatCombo(insertCombo), '⌘K')
assert.equal(formatCombo({ key: 'f', meta: true, shift: true, alt: false }), '⌘⇧F')
assert.equal(formatCombo({ key: ',', meta: true, shift: false, alt: false }), '⌘,')
assert.equal(formatCombo(null), '未设置')
assert.equal(formatCombo({ key: 'backspace', meta: true, shift: false, alt: false }), '⌘⌫')
assert.equal(formatCombo(DEFAULT_SHORTCUTS.toggleSurface), '⌘⇧I')
assert.equal(matchesCombo(keyEvent('I', { meta: true, shift: true }), DEFAULT_SHORTCUTS.toggleSurface), true)
assert.equal(matchesCombo(keyEvent('E', { meta: true, shift: true }), DEFAULT_SHORTCUTS.toggleSurface), false)

// 组合键匹配要求修饰键完全一致。
assert.equal(matchesCombo(keyEvent('k', { meta: true }), insertCombo), true)
assert.equal(matchesCombo(keyEvent('k'), insertCombo), false)
assert.equal(matchesCombo(keyEvent('K', { meta: true }), insertCombo), true)
assert.equal(matchesCombo(keyEvent('k', { meta: true, shift: true }), insertCombo), false)

// 事件里读出的组合保留修饰键状态。
const combo = comboFromEvent(keyEvent('F', { meta: true, shift: true }))
assert.deepEqual(combo, { key: 'f', meta: true, shift: true, alt: false })

// 修饰键单独按下不算组合。
assert.equal(comboFromEvent(keyEvent('Meta')), null)
assert.equal(comboFromEvent(keyEvent('Shift')), null)

// 出厂组合全部带 ⌘，插件只在 macOS 与 iPadOS 上运行。
for (const definition of SHORTCUT_DEFINITIONS) {
  assert.equal(definition.default.meta, true, `${definition.id} 缺少 ⌘`)
  assert.equal(DEFAULT_SHORTCUTS[definition.id].key, definition.default.key)
}

// 冲突检测：与另一个操作撞键时能指出是哪一个。
const map = {
  insertCard: { key: 'k', meta: true, shift: false, alt: false },
  save: { key: 's', meta: true, shift: false, alt: false },
  focusMode: { key: 'f', meta: true, shift: true, alt: false },
  toggleSurface: { key: 'e', meta: true, shift: true, alt: false },
  openSettings: { key: ',', meta: true, shift: false, alt: false },
} as Record<string, KeyCombo>

const clash = findConflict(map as never, 'save', { key: 'k', meta: true, shift: false, alt: false })
assert.ok(clash)
assert.equal(clash.id, 'insertCard')

const noClash = findConflict(map as never, 'save', { key: 'g', meta: true, shift: false, alt: false })
assert.equal(noClash, null)

// 自定义判定。
assert.equal(isCustomized('insertCard', DEFAULT_SHORTCUTS.insertCard), false)
assert.equal(isCustomized('insertCard', { key: 'j', meta: true, shift: false, alt: false }), true)
assert.equal(isCustomized('insertCard', null), true)

console.log('快捷键测试通过')
