/**
 * 文稿行。
 *
 * 一行文稿同时承担四种交互：
 * - 单击打开文稿；
 * - 左右轻扫露出动作抽屉，左侧是移动与删除，右侧是加标签；
 * - 长按浮起后拖拽到文件夹或面包屑完成归档；
 * - 标签用 TagPlus 图标唤起标签面板，标签自身可轻扫移除。
 *
 * 手势的裁决交给 useRowGesture，轻扫与拖拽互斥，不会同时发生。
 */

import { FolderInput, TagPlus, Trash2, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { relativeTime } from '../../lib/format'
import type { WriterDocument } from '../../types'
import { useRowGesture } from './useRowGesture'

export interface DocFolderChoice {
  id: string
  label: string
}

interface DocRowProps {
  doc: WriterDocument
  isActive: boolean
  /** 可以移入的文件夹，按完整路径给出名称。 */
  folderChoices: DocFolderChoice[]
  /** 拖拽经过时的落点提示，null 表示不在落点上。 */
  isDropTarget: 'before' | 'after' | null
  onSelect: () => void
  onDelete: () => void
  onMove: (folderId: string | null) => void
  onRemoveTag: (tag: string) => void
  /** 打开标签面板。 */
  onOpenTagPicker: (documentId: string, anchor: HTMLElement) => void
  /** 拖拽开始，坐标为指针位置。 */
  onDragStart: (documentId: string, title: string, x: number, y: number) => void
  /** 拖拽中，坐标为指针位置。 */
  onDragMove: (x: number, y: number) => void
  /** 拖拽结束，坐标为指针位置。 */
  onDragEnd: (x: number, y: number, moved: boolean) => void
}

export function DocRow({
  doc,
  isActive,
  folderChoices,
  isDropTarget,
  onSelect,
  onDelete,
  onMove,
  onRemoveTag,
  onOpenTagPicker,
  onDragStart,
  onDragMove,
  onDragEnd,
}: DocRowProps) {
  const [removingTag, setRemovingTag] = useState<string | null>(null)

  const gesture = useRowGesture({
    onSelect,
    onDragStart: (x, y) => onDragStart(doc.id, doc.title || '未命名文稿', x, y),
    onDragMove,
    onDragEnd,
  })

  const tags = doc.tags ?? []

  // 标签芯片轻扫移除。
  const tagPointerRef = useRef<{ x: number; id: string } | null>(null)

  const handleTagPointerDown = (event: React.PointerEvent<HTMLSpanElement>, tag: string) => {
    tagPointerRef.current = { x: event.clientX, id: tag }
  }

  const handleTagPointerMove = (event: React.PointerEvent<HTMLSpanElement>, tag: string) => {
    const start = tagPointerRef.current
    if (!start || start.id !== tag) return
    if (Math.abs(event.clientX - start.x) > 14) {
      event.stopPropagation()
      setRemovingTag(tag)
    }
  }

  const handleTagPointerUp = (event: React.PointerEvent<HTMLSpanElement>, tag: string) => {
    const start = tagPointerRef.current
    tagPointerRef.current = null
    if (!start || start.id !== tag) return
    if (removingTag === tag) {
      event.stopPropagation()
      onRemoveTag(tag)
      setRemovingTag(null)
    }
  }

  /** 可移入的文件夹菜单，首个即动作抽屉里的“移动”。 */
  const moveTargets = folderChoices.filter((choice) => choice.id !== doc.folderId)
  /** 移动菜单是否展开。 */
  const [moveOpen, setMoveOpen] = useState(false)

  return (
    <div
      className={`doc-row${isActive ? ' is-active' : ''}${gesture.dragging ? ' is-dragging' : ''}${
        gesture.offset !== 0 ? ' is-swiped' : ''
      }${isDropTarget === 'before' ? ' is-drop-before' : ''}${
        isDropTarget === 'after' ? ' is-drop-after' : ''
      }`}
      data-drop-kind="row"
      data-drop-id={doc.id}
      onWheel={gesture.onWheel}
    >
      {/* 动作抽屉：向左滑出移动与删除，向右滑出加标签。抽屉展开时按钮才进入无障碍树。 */}
      <div className="doc-row-underlay" aria-hidden="true">
        <div className="doc-row-underlay-group">
          <button
            type="button"
            className="doc-row-underlay-action is-tag"
            onClick={(event) => {
              event.stopPropagation()
              onOpenTagPicker(doc.id, event.currentTarget)
            }}
            tabIndex={gesture.offset === 0 ? -1 : 0}
          >
            <TagPlus size={15} strokeWidth={2} />
            <span>加标签</span>
          </button>
        </div>
        <div className="doc-row-underlay-group">
          <div className="doc-row-move">
            <button
              type="button"
              className="doc-row-underlay-action is-move"
              onClick={(event) => {
                event.stopPropagation()
                setMoveOpen((open) => !open)
              }}
              tabIndex={gesture.offset === 0 ? -1 : 0}
            >
              <FolderInput size={15} strokeWidth={2} />
              <span>移动</span>
            </button>
            {moveOpen && (
              <div className="doc-row-move-menu">
                <button type="button" onClick={() => onMove(null)}>根目录</button>
                {moveTargets.map((choice) => (
                  <button key={choice.id} type="button" onClick={() => onMove(choice.id)}>
                    {choice.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className="doc-row-underlay-action is-delete"
            onClick={(event) => {
              event.stopPropagation()
              onDelete()
            }}
            tabIndex={gesture.offset === 0 ? -1 : 0}
          >
            <Trash2 size={15} strokeWidth={2} />
            <span>删除</span>
          </button>
        </div>
      </div>

      <div
        className="doc-row-surface"
        data-swiping={gesture.swiping ? 'true' : 'false'}
        style={{ transform: `translateX(${gesture.offset}px)` }}
        onPointerDown={gesture.onPointerDown}
        onPointerMove={gesture.onPointerMove}
        onPointerUp={gesture.onPointerUp}
        onPointerCancel={gesture.onPointerCancel}
        onContextMenu={(event) => {
          event.preventDefault()
          onOpenTagPicker(doc.id, event.currentTarget)
        }}
      >
        <button type="button" className="doc-row-main" onClick={onSelect}>
          <span className="doc-row-title">{doc.title || '未命名文稿'}</span>
          <span className="doc-row-time">{relativeTime(doc.updatedAt)}</span>
        </button>

        {/* 标签与快捷操作同处第二行，紧贴标题下方，不留空行。 */}
        <div className="doc-row-sub">
          <div className="doc-row-tags">
            {tags.map((item) => (
              <span
                key={item}
                className={`doc-row-tag${removingTag === item ? ' is-removing' : ''}`}
                onPointerDown={(event) => handleTagPointerDown(event, item)}
                onPointerMove={(event) => handleTagPointerMove(event, item)}
                onPointerUp={(event) => handleTagPointerUp(event, item)}
                onPointerCancel={() => setRemovingTag(null)}
              >
                {item}
                <button
                  type="button"
                  className="doc-row-tag-remove"
                  onClick={(event) => {
                    event.stopPropagation()
                    onRemoveTag(item)
                  }}
                  title={`去掉标签「${item}」`}
                  aria-label={`去掉标签「${item}」`}
                >
                  <X size={9} strokeWidth={2.4} />
                </button>
              </span>
            ))}
            {/* 添加标签按钮紧跟在标签之后，没有标签时贴着标题一侧，不单独占一行。 */}
            <button
              type="button"
              className="doc-row-tag-add"
              onClick={(event) => {
                event.stopPropagation()
                onOpenTagPicker(doc.id, event.currentTarget)
              }}
              title="添加标签"
              aria-label="添加标签"
            >
              <TagPlus size={13} strokeWidth={2} />
            </button>
          </div>

          {/* 快捷操作常驻可见，触屏与键鼠共用同一套入口。 */}
          <div className="doc-row-side">
            <button
              type="button"
              className="doc-row-action"
              disabled={moveTargets.length === 0}
              onClick={(event) => {
                event.stopPropagation()
                setMoveOpen((open) => !open)
              }}
              title="移入文件夹"
              aria-label={`把「${doc.title || '未命名文稿'}」移入文件夹`}
            >
              <FolderInput size={14} strokeWidth={2} />
            </button>
            <button
              type="button"
              className="doc-row-action is-danger"
              onClick={(event) => {
                event.stopPropagation()
                onDelete()
              }}
              title="删除文稿"
              aria-label={`删除「${doc.title || '未命名文稿'}」`}
            >
              <Trash2 size={14} strokeWidth={2} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
