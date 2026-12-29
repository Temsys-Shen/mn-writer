/**
 * 写作编辑器。
 *
 * 编辑器实例随文稿一起重建。
 * ProseMirror 的撤销栈属于编辑器实例，跨文稿共用同一个实例，
 * 切换文稿后的撤销操作会回滚上一份文稿的编辑，并把那份内容写进当前文稿。
 */

import type { Editor, Extensions, JSONContent } from '@tiptap/core'
import { useEditor } from '@tiptap/react'
import { useEffect, useRef } from 'react'
import { takeDraggedCard } from '../editor/dragCard'
import { insertCardBlock } from '../editor/insertCard'
import { canAcceptDrop, parseDrop } from '../editor/dropPayload'
import { refreshCardInEditor } from '../editor/refreshCard'
import { countInsertedCards } from '../lib/inserted'
import { loadOpenExcerptMenu } from '../lib/storage'
import { getAdapter } from '../mn'
import { loadCardDirect } from '../mn/cards'
import { createExcerptFromSelection, loadExcerptCard } from '../mn/excerpts'
import type { MnCard } from '../types'

interface WriterEditorOptions {
  extensions: Extensions
  content: JSONContent
  /** 文稿标识，文稿切换时重建编辑器。 */
  documentId: string
  /** 是否可编辑。没有文稿时正文不接受输入。 */
  editable: boolean
  /** 卡片被拖入正文。 */
  onDropCard: (card: MnCard, count: number) => void
  /** 文档选区被拖入正文，摘录已经创建。 */
  onDropExcerpt: (card: MnCard) => void
  /** 摘录创建与读卡期间的状态提示。 */
  onDropPending?: (message: string | null) => void
  /** 拖入失败时的提示。 */
  onDropError: (message: string) => void
  /** 正文发生变化。 */
  onUpdate: (editor: Editor) => void
}

/**
 * 等待提示的最长停留时间。
 *
 * 宿主长时间不回应时，等待提示不能一直挂着，
 * 否则用户看不到后续的错误提示。
 */
const PENDING_TIMEOUT = 20_000

export function useWriterEditor({
  extensions,
  content,
  documentId,
  editable,
  onDropCard,
  onDropExcerpt,
  onDropPending,
  onDropError,
  onUpdate,
}: WriterEditorOptions) {
  const dropRef = useRef(onDropCard)
  const excerptRef = useRef(onDropExcerpt)
  const pendingRef = useRef(onDropPending)
  const errorRef = useRef(onDropError)
  const updateRef = useRef(onUpdate)
  const editorRef = useRef<Editor | null>(null)

  useEffect(() => {
    dropRef.current = onDropCard
  }, [onDropCard])
  useEffect(() => {
    excerptRef.current = onDropExcerpt
  }, [onDropExcerpt])
  useEffect(() => {
    pendingRef.current = onDropPending
  }, [onDropPending])
  useEffect(() => {
    errorRef.current = onDropError
  }, [onDropError])
  useEffect(() => {
    updateRef.current = onUpdate
  }, [onUpdate])

  /** 把拖入的内容放到正文里。 */
  const insertDroppedPayload = async (
    current: Editor,
    position: number,
    payload: ReturnType<typeof parseDrop>,
  ): Promise<void> => {
    if (!payload) return
    try {
      if (payload.kind === 'card') {
        const [fresh] = await getAdapter().getCards([payload.cardId])
        const card = fresh ?? (await loadCardDirect(payload.cardId))
        if (!card) {
          errorRef.current('找不到这张卡片')
          return
        }
        if (!insertCardBlock(current, card, position)) return
        const count = countInsertedCards(current.getJSON()).get(card.id) ?? 1
        dropRef.current(card, count)
        return
      }
      // 文档选区与图片都走摘录，由宿主创建摘录并带出图片。
      // 摘录创建与卡片读回要等待宿主，等待期间先告知用户。
      // 等待提示带兜底超时，宿主长时间不回应时提示自行撤掉。
      let settled = false
      const timer = window.setTimeout(() => {
        if (settled) return
        settled = true
        pendingRef.current?.(null)
      }, PENDING_TIMEOUT)
      const finishPending = () => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        pendingRef.current?.(null)
      }
      pendingRef.current?.('正在创建摘录…')
      const excerpt = await createExcerptFromSelection()
      if (!excerpt.ok || !excerpt.cardId) {
        finishPending()
        errorRef.current(excerpt.reason ?? '摘录创建失败')
        return
      }
      const result = await loadExcerptCard(excerpt.cardId, excerpt.text ?? '')
      finishPending()
      if (!result) {
        errorRef.current('摘录已创建，但读不到卡片内容')
        return
      }
      if (current.isDestroyed) return
      const inserted = insertCardBlock(current, result.card, position, {
        openExcerptMenu: result.refreshed && loadOpenExcerptMenu(),
      })
      if (inserted) excerptRef.current(result.card)
    } catch (error) {
      pendingRef.current?.(null)
      errorRef.current(error instanceof Error ? error.message : String(error))
    }
  }

  const editor = useEditor(
    {
      extensions,
      content,
      editorProps: {
        attributes: {
          class: 'mn-editor',
          spellcheck: 'true',
        },
        handleDOMEvents: {
          dragover: (_view, event) => {
            const transfer = (event as DragEvent).dataTransfer
            if (!transfer || !canAcceptDrop(transfer)) return false
            // 悬停时声明可以放入，插入位置由落点决定。
            // 不加任何高亮：虚线框既多余，拖拽取消时又撤不掉。
            event.preventDefault()
            if (transfer.dropEffect) transfer.dropEffect = 'copy'
            return false
          },
        },
        handleDrop: (view, event) => {
          const current = editorRef.current
          if (!current) return false
          const transfer = event.dataTransfer
          if (!transfer) return false
          const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
          const position = coords?.pos ?? view.state.doc.content.size

          // 侧栏卡片走内存里的记录立刻插入，同时后台按权威接口刷新一次。
          const dragged = takeDraggedCard()
          if (dragged) {
            if (!insertCardBlock(current, dragged, position)) return false
            const count = countInsertedCards(current.getJSON()).get(dragged.id) ?? 1
            dropRef.current(dragged, count)
            void refreshCardInEditor(current, dragged.id)
            event.preventDefault()
            return true
          }

          const payload = parseDrop(transfer)
          if (!payload) return false
          event.preventDefault()

          // 读卡与创建摘录要等待宿主响应，放到后台完成。
          void insertDroppedPayload(current, position, payload)
          return true
        },
      },
      shouldRerenderOnTransaction: false,
      onUpdate: ({ editor: current }) => updateRef.current(current),
    },
    [extensions, documentId],
  )

  useEffect(() => {
    editorRef.current = editor
  }, [editor])

  useEffect(() => {
    editor?.setEditable(editable)
  }, [editor, editable])

  return editor
}
