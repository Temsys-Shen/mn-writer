import type { Editor } from '@tiptap/core'
import { getAdapter } from '../mn'
import { mergeCardDetails } from '../mn/cardStore'
import { clearFailedMedia } from '../mn/media'
import type { MnCard } from '../types'

/**
 * 后台刷新正文里已插入的卡片，把快照更新为与「刷新卡片内容」一致的权威数据。
 *
 * 使用 `addToHistory: false` 避免污染编辑器的撤销栈。
 */
export async function refreshCardInEditor(
  editor: Editor,
  cardId: string,
): Promise<MnCard | null> {
  if (!cardId || editor.isDestroyed) return null
  let fresh: MnCard | undefined
  try {
    const cards = await getAdapter().getCards([cardId])
    fresh = cards[0]
  } catch {
    return null
  }
  if (!fresh || editor.isDestroyed) return null

  clearFailedMedia(fresh.id)
  mergeCardDetails([fresh])

  const positions: number[] = []
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'cardBlock') return
    const id =
      typeof node.attrs.cardId === 'string' && node.attrs.cardId
        ? node.attrs.cardId
        : ((node.attrs.snapshot as { id?: string } | null)?.id ?? '')
    if (id === fresh.id) positions.push(pos)
  })
  if (positions.length === 0) return fresh

  const tr = editor.state.tr
  for (const pos of [...positions].reverse()) {
    const node = editor.state.doc.nodeAt(pos)
    if (!node || node.type.name !== 'cardBlock') continue
    tr.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      cardId: fresh.id,
      snapshot: fresh,
    })
  }
  if (tr.steps.length > 0) {
    tr.setMeta('addToHistory', false)
    editor.view.dispatch(tr)
  }
  return fresh
}
