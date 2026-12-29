import type { Editor, JSONContent } from '@tiptap/core'
import type { MnCard } from '../types'
import { requestExcerptMenu } from './excerptMenu'

function cardContent(card: MnCard): JSONContent[] {
  return [
    {
      type: 'cardBlock',
      attrs: { cardId: card.id, snapshot: card },
    },
    { type: 'paragraph' },
  ]
}

export function insertCardBlock(
  editor: Editor,
  card: MnCard,
  position: number,
  options?: { openExcerptMenu: boolean },
): boolean {
  const insertion = editor
    .chain()
    .insertContentAt(position, cardContent(card), { updateSelection: true })
  if (options?.openExcerptMenu) {
    insertion.command(({ tr }) => {
      requestExcerptMenu(tr, card)
      return true
    })
  }
  return insertion.focus().scrollIntoView().run()
}
