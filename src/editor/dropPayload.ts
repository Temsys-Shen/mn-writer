/**
 * 拖入编辑器的载荷。
 *
 * 三种来源：侧栏卡片、文档选区、图片文件。
 *
 * 文档选区由宿主的当前选区决定，拖拽事件里的文字只作交叉校验，
 * 因为 MarginNote 文档里的选区坐标只有宿主自己清楚。
 */

export const CARD_DRAG_TYPE = 'application/x-mn-card'

export type DropPayload =
  | { kind: 'card'; cardId: string }
  | { kind: 'selection'; text: string }
  | { kind: 'image'; blob: Blob; mimeType: string }

interface SelectionPayload {
  kind: 'selection'
  text: string
}

/** 取出侧栏卡片拖入的标识。 */
function readCardId(transfer: DataTransfer): string | null {
  const value = transfer.getData(CARD_DRAG_TYPE) || transfer.getData('text/plain')
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

/** 取出图片文件。 */
function readImage(transfer: DataTransfer): { blob: Blob; mimeType: string } | null {
  const items = Array.from(transfer.items ?? [])
  for (const item of items) {
    if (item.kind !== 'file') continue
    const type = item.type || ''
    if (!type.startsWith('image/')) continue
    const file = item.getAsFile()
    if (!file) continue
    return { blob: file, mimeType: type }
  }
  const files = Array.from(transfer.files ?? [])
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue
    return { blob: file, mimeType: file.type }
  }
  return null
}

/** 取出纯文本。 */
function readText(transfer: DataTransfer): string {
  try {
    return transfer.getData('text/plain').trim()
  } catch {
    return ''
  }
}

/**
 * 解析拖入内容。
 *
 * 卡片优先，其次图片，最后是纯文本。
 * 纯文本可能来自卡片标识，因此卡片类型要在纯文本之前判断。
 */
export function parseDrop(transfer: DataTransfer): DropPayload | null {
  const cardId = readCardId(transfer)
  if (cardId && transfer.types.includes(CARD_DRAG_TYPE)) {
    return { kind: 'card', cardId }
  }
  const image = readImage(transfer)
  if (image) return { kind: 'image', ...image }
  const text = readText(transfer)
  if (!text) return null
  const selection: SelectionPayload = { kind: 'selection', text }
  return selection
}

/** 拖入内容是否可以接收。 */
export function canAcceptDrop(transfer: DataTransfer): boolean {
  const types = Array.from(transfer.types ?? [])
  if (types.includes(CARD_DRAG_TYPE)) return true
  if (types.includes('Files')) return true
  if (types.includes('text/plain')) return true
  return false
}