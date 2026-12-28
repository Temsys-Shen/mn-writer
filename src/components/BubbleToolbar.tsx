import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { useEffect, useState } from 'react'
import {
  Bold,
  Check,
  Code2,
  Highlighter,
  Italic,
  Link2,
  Strikethrough,
  Underline,
} from 'lucide-react'

interface BubbleToolbarProps {
  editor: Editor
}

export function BubbleToolbar({ editor }: BubbleToolbarProps) {
  /** 链接输入框是否展开。嵌入形态没有系统输入弹窗，链接地址只能用页面内的输入框。 */
  const [linkOpen, setLinkOpen] = useState(false)
  const [draft, setDraft] = useState('')

  // 选中范围一变就收起链接输入框，避免它留在旧的选文上。
  useEffect(() => {
    const close = () => setLinkOpen(false)
    editor.on('selectionUpdate', close)
    return () => {
      editor.off('selectionUpdate', close)
    }
  }, [editor])
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      underline: current.isActive('underline'),
      strike: current.isActive('strike'),
      highlight: current.isActive('highlight'),
      code: current.isActive('code'),
      link: current.isActive('link'),
    }),
  })

  const setLink = () => {
    const previous = editor.getAttributes('link').href as string | undefined
    setDraft(previous ?? 'https://')
    setLinkOpen(true)
  }

  /** 应用输入的链接。地址为空时移除链接。 */
  const applyLink = () => {
    const url = draft.trim()
    setLinkOpen(false)
    if (!url) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run()
      return
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  }

  return (
    <BubbleMenu
      editor={editor}
      shouldShow={({ editor: current, from, to }) =>
        from !== to && current.state.selection.$from.parent.inlineContent
      }
      options={{ placement: 'top', offset: 8 }}
    >
      <div className="bubble">
        <button
          type="button"
          className={state.bold ? 'is-active' : ''}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="加粗"
        >
          <Bold size={15} strokeWidth={2} />
        </button>
        <button
          type="button"
          className={state.italic ? 'is-active' : ''}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="斜体"
        >
          <Italic size={15} strokeWidth={2} />
        </button>
        <button
          type="button"
          className={state.underline ? 'is-active' : ''}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="下划线"
        >
          <Underline size={15} strokeWidth={2} />
        </button>
        <button
          type="button"
          className={state.strike ? 'is-active' : ''}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="删除线"
        >
          <Strikethrough size={15} strokeWidth={2} />
        </button>
        <span className="bubble-sep" />
        <button
          type="button"
          className={state.highlight ? 'is-active' : ''}
          onClick={() => editor.chain().focus().toggleHighlight().run()}
          title="高亮"
        >
          <Highlighter size={15} strokeWidth={2} />
        </button>
        <button
          type="button"
          className={state.code ? 'is-active' : ''}
          onClick={() => editor.chain().focus().toggleCode().run()}
          title="行内代码"
        >
          <Code2 size={15} strokeWidth={2} />
        </button>
        <button
          type="button"
          className={state.link ? 'is-active' : ''}
          onClick={setLink}
          title="链接"
        >
          <Link2 size={15} strokeWidth={2} />
        </button>
        {linkOpen && (
          <span className="bubble-link">
            <input
              type="url"
              value={draft}
              autoFocus
              placeholder="粘贴链接地址"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  applyLink()
                }
                if (event.key === 'Escape') setLinkOpen(false)
              }}
            />
            <button
              type="button"
              className="bubble-link-apply"
              onClick={applyLink}
              title="应用链接"
            >
              <Check size={15} strokeWidth={2.2} />
            </button>
          </span>
        )}
      </div>
    </BubbleMenu>
  )
}
