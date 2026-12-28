/**
 * 文件夹行。
 *
 * 点击进入文件夹，行尾的按钮负责重命名与删除。
 * 文稿长按拖到这一行上会完成归档，因此这行同时是一个投放目标。
 */

import { Folder, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { WriterFolder } from '../../types'

interface DocFolderRowProps {
  folder: WriterFolder
  /** 文件夹里的文稿数量。 */
  count: number
  /** 拖拽经过时高亮。 */
  isDropTarget: boolean
  onOpen: () => void
  onRename: (name: string) => void
  onDelete: () => void
}

export function DocFolderRow({
  folder,
  count,
  isDropTarget,
  onOpen,
  onRename,
  onDelete,
}: DocFolderRowProps) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(folder.name)

  if (editing) {
    return (
      <form
        className="doc-folder-rename"
        onSubmit={(event) => {
          event.preventDefault()
          setEditing(false)
          onRename(name)
        }}
      >
        <input
          className="doc-folder-input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            setEditing(false)
            onRename(name)
          }}
          aria-label="文件夹名称"
          autoFocus
        />
      </form>
    )
  }

  return (
    <div
      className={`doc-row doc-folder-row${isDropTarget ? ' is-drop-target' : ''}`}
      data-drop-kind="folder"
      data-drop-id={folder.id}
    >
      <button type="button" className="doc-row-main" onClick={onOpen}>
        <span className="doc-folder-name">
          <Folder size={14} strokeWidth={1.9} />
          {folder.name}
        </span>
        <span className="doc-row-time">{count} 篇</span>
      </button>

      {/* 快捷操作常驻可见，触屏与键鼠共用同一套入口。 */}
      <div className="doc-row-side">
        <button
          type="button"
          className="doc-row-action"
          onClick={() => {
            setName(folder.name)
            setEditing(true)
          }}
          title="重命名文件夹"
          aria-label={`重命名文件夹「${folder.name}」`}
        >
          <Pencil size={14} strokeWidth={2} />
        </button>
        <button
          type="button"
          className="doc-row-action is-danger"
          onClick={onDelete}
          title="删除文件夹"
          aria-label={`删除文件夹「${folder.name}」`}
        >
          <Trash2 size={14} strokeWidth={2} />
        </button>
      </div>
    </div>
  )
}
