import type { Editor } from '@tiptap/core'
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { MnCard } from '../types'

const menuKey = new PluginKey<DecorationSet>('excerptMenu')

/** 将一次打开菜单的请求附在新插入的节点上，编辑位置移动时一并映射。 */
export function createExcerptMenuPlugin() {
  return new Plugin({
    key: menuKey,
    state: {
      init: () => DecorationSet.empty,
      apply(transaction, previous) {
        const request = transaction.getMeta(menuKey) as MnCard | null | undefined
        if (request === undefined) return previous.map(transaction.mapping, transaction.doc)
        if (!request) return DecorationSet.empty

        const decorations: Decoration[] = []
        transaction.doc.descendants((node, position) => {
          if (node.type.name !== 'cardBlock' || node.attrs.snapshot !== request) return
          decorations.push(Decoration.node(position, position + node.nodeSize, {}, { excerptMenu: true }))
        })
        return DecorationSet.create(transaction.doc, decorations)
      },
    },
    props: {
      decorations: (state) => menuKey.getState(state),
    },
  })
}

export function clearExcerptMenu(editor: Editor, position: number | undefined): void {
  if (editor.isDestroyed || position === undefined) return
  if (menuKey.getState(editor.state)?.find(position, position).some((item) => item.from === position)) {
    editor.view.dispatch(editor.state.tr.setMeta(menuKey, null))
  }
}

export function requestExcerptMenu(transaction: Transaction, card: MnCard): void {
  transaction.setMeta(menuKey, card)
}
