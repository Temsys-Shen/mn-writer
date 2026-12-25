/**
 * 交叉引用目标与文稿统计。
 *
 * 两者都从正文的 JSON 快照得出，随正文变化更新。
 */

import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { useMemo } from 'react'
import { collectDocumentStats } from '../lib/documentStats'
import { useCrossRefTargets } from './useDocumentInsertions'

export function useEditorCrossReference(editor: Editor | null) {
  /** 可被交叉引用的目标，随正文变化更新。 */
  const crossRefDoc = useEditorState({
    editor,
    selector: ({ editor: current }) => (current ? current.getJSON() : null),
  })
  const crossRefTargets = useCrossRefTargets(crossRefDoc)

  /** 文稿统计数据，供统计面板展示。 */
  const stats = useMemo(() => {
    if (!crossRefDoc) return collectDocumentStats({ type: 'doc', content: [] })
    return collectDocumentStats(crossRefDoc)
  }, [crossRefDoc])

  return { crossRefDoc, crossRefTargets, stats }
}
