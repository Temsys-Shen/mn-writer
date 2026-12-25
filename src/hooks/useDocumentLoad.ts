/**
 * 文稿装载。
 *
 * 编辑器实例随文稿重建。装载内容按编辑器实例记录，
 * 同一个实例只装载一次，避免重复触发自动保存。
 */

import type { Editor } from '@tiptap/core'
import { useEffect, useRef, useState } from 'react'
import { loadDocumentContent } from '../editor/documentLoad'
import type { WriterDocument } from '../types'

interface DocumentLoadOptions {
  editor: Editor | null
  /** 当前文稿的标识。 */
  activeId: string
  /** 按标识取文稿。 */
  getDocument: (id: string) => WriterDocument | undefined
  /** 装载之后刷新正文派生状态。 */
  syncDerivedState: (editor: Editor) => void
}

/** 装载当前文稿的正文，返回装载完成的次数。 */
export function useDocumentLoad({
  editor,
  activeId,
  getDocument,
  syncDerivedState,
}: DocumentLoadOptions): number {
  const [loadedRevision, setLoadedRevision] = useState(0)
  const loadedEditorRef = useRef<{ editor: Editor; documentId: string } | null>(null)

  useEffect(() => {
    if (!editor) return
    if (loadedEditorRef.current?.editor === editor) return
    loadedEditorRef.current = { editor, documentId: activeId }
    const document = getDocument(activeId)
    if (!document) return
    const timer = window.setTimeout(() => {
      // 装载文稿属于结构替换，不进入撤销栈，也不触发自动保存。
      loadDocumentContent(editor, document.content)
      syncDerivedState(editor)
      setLoadedRevision((value) => value + 1)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [activeId, editor, getDocument, syncDerivedState])

  return loadedRevision
}
