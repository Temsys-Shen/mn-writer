/**
 * 文稿面板。
 *
 * 文件夹按层展示：面包屑给出位置，列表里是当前层的子文件夹与文稿。
 * 标签筛选条收在列表上方，多选时只留下同时带有全部选中标签的文稿。
 *
 * 拖拽归档由本组件统一结算：文稿行只负责把手势报上来，
 * 落点判断、幽灵卡片与投放高亮都放在这里，避免每行各写一套。
 */

import { useCallback, useMemo, useRef, useState } from 'react'
import type { WriterDocument, WriterFolder } from '../../types'
import { ConfirmDialog } from '../ConfirmDialog'
import { EmptyState } from '../EmptyState'
import { DocBreadcrumb } from './DocBreadcrumb'
import { DocFolderRow } from './DocFolderRow'
import { DocRow, type DocFolderChoice } from './DocRow'
import { DocTagBar, type DocTagCount } from './DocTagBar'
import { TagPicker } from './TagPicker'

interface DocsPanelProps {
  documents: WriterDocument[]
  folders: WriterFolder[]
  activeId: string
  onSelectDocument: (id: string) => void
  onNewDocument: (folderId: string | null) => void
  onDeleteDocument: (id: string) => void
  onCreateFolder: (name: string, parentId: string | null) => void
  onRenameFolder: (id: string, name: string) => void
  onDeleteFolder: (id: string) => void
  onMoveDocument: (documentId: string, folderId: string | null) => void
  onAddTag: (documentId: string, tag: string) => void
  onRemoveTag: (documentId: string, tag: string) => void
  /** 按给定顺序重排文稿，列表内拖拽调序时使用。 */
  onReorderDocuments: (documentIds: string[]) => void
}

/** 一次拖拽的落点。 */
interface DropPoint {
  kind: 'folder' | 'breadcrumb' | 'row'
  id: string
  before: boolean
}

/** 从根层到指定文件夹的路径。 */
function pathOf(folders: WriterFolder[], id: string | null): WriterFolder[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const path: WriterFolder[] = []
  let current = id ? byId.get(id) : undefined
  while (current) {
    path.unshift(current)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return path
}

/** 文件夹的完整路径名称。 */
function labelOf(folders: WriterFolder[], id: string): string {
  return pathOf(folders, id)
    .map((folder) => folder.name)
    .join(' / ')
}

export function DocsPanel({
  documents,
  folders,
  activeId,
  onSelectDocument,
  onNewDocument,
  onDeleteDocument,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveDocument,
  onAddTag,
  onRemoveTag,
  onReorderDocuments,
}: DocsPanelProps) {
  const [folderId, setFolderId] = useState<string | null>(null)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [pendingFolder, setPendingFolder] = useState<WriterFolder | null>(null)
  const [pendingDocument, setPendingDocument] = useState<WriterDocument | null>(null)

  /** 正在拖拽的文稿与幽灵卡片位置。 */
  const [drag, setDrag] = useState<{ title: string; x: number; y: number } | null>(null)
  /** 当前悬停的落点，用于高亮目标。 */
  const [dropPoint, setDropPoint] = useState<DropPoint | null>(null)
  /** 标签面板的宿主文稿与锚点。 */
  const [tagPicker, setTagPicker] = useState<{ docId: string; anchor: HTMLElement } | null>(null)

  const dragStateRef = useRef<{ docId: string; title: string; x: number; y: number } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const folderIds = useMemo(() => new Set(folders.map((folder) => folder.id)), [folders])

  /** 文稿实际所在的文件夹。指向已删除文件夹的文稿按未归类处理。 */
  const folderOf = (doc: WriterDocument): string | null =>
    doc.folderId && folderIds.has(doc.folderId) ? doc.folderId : null

  const path = useMemo(() => pathOf(folders, folderId), [folders, folderId])

  const childFolders = useMemo(
    () => folders.filter((folder) => (folder.parentId ?? null) === folderId),
    [folderId, folders],
  )

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const doc of documents) {
      const id = folderOf(doc)
      if (!id) continue
      map.set(id, (map.get(id) ?? 0) + 1)
    }
    return map
    // folderOf 依赖 folderIds，随 folders 变化。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [documents, folderIds])

  const tagCounts = useMemo<DocTagCount[]>(() => {
    const map = new Map<string, number>()
    for (const doc of documents) {
      for (const tag of doc.tags ?? []) map.set(tag, (map.get(tag) ?? 0) + 1)
    }
    return [...map.entries()]
      .map(([tag, count]) => ({ tag, count }))
      .sort((left, right) => right.count - left.count || left.tag.localeCompare(right.tag))
  }, [documents])

  /** 全部可用标签，供标签面板挑选。 */
  const allTags = useMemo(() => tagCounts.map((item) => item.tag), [tagCounts])

  const visibleDocuments = useMemo(
    () =>
      documents.filter((doc) => {
        if (folderOf(doc) !== folderId) return false
        if (selectedTags.length === 0) return true
        const tags = doc.tags ?? []
        return selectedTags.every((tag) => tags.includes(tag))
      }),
    // folderOf 依赖 folderIds，随 folders 变化。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [documents, folderId, folderIds, selectedTags],
  )

  const folderChoices = useMemo<DocFolderChoice[]>(
    () =>
      folders.map((folder) => ({
        id: folder.id,
        label: labelOf(folders, folder.id),
      })),
    [folders],
  )

  const toggleTag = (tag: string) => {
    setSelectedTags((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    )
  }

  const submitFolder = () => {
    setCreating(false)
    if (name.trim()) onCreateFolder(name, folderId)
    setName('')
  }

  const pendingFolderCount = pendingFolder ? (counts.get(pendingFolder.id) ?? 0) : 0

  /** 打开标签面板。 */
  const openTagPicker = useCallback((docId: string, anchor: HTMLElement) => {
    setTagPicker({ docId, anchor })
  }, [])

  const toggleDocTag = useCallback(
    (tag: string) => {
      if (!tagPicker) return
      const doc = documents.find((item) => item.id === tagPicker.docId)
      if (!doc) return
      if ((doc.tags ?? []).includes(tag)) onRemoveTag(tagPicker.docId, tag)
      else onAddTag(tagPicker.docId, tag)
    },
    [documents, onAddTag, onRemoveTag, tagPicker],
  )

  /** 解析指针位置对应的落点。 */
  const resolveDropPoint = useCallback((x: number, y: number): DropPoint | null => {
    const elements = document.elementsFromPoint(x, y)
    for (const element of elements) {
      const node = element as HTMLElement
      const kind = node.dataset?.dropKind
      if (kind === 'folder' || kind === 'breadcrumb') {
        return { kind, id: node.dataset?.dropId ?? '', before: true }
      }
      if (kind === 'row') {
        const rect = node.getBoundingClientRect()
        return {
          kind: 'row',
          id: node.dataset?.dropId ?? '',
          before: y < rect.top + rect.height / 2,
        }
      }
    }
    return null
  }, [])

  const handleDragStart = useCallback(
    (documentId: string, title: string, x: number, y: number) => {
      dragStateRef.current = { docId: documentId, title, x, y }
      setDrag({ title, x, y })
    },
    [],
  )

  const handleDragMove = useCallback((x: number, y: number) => {
    const current = dragStateRef.current
    if (!current) return
    dragStateRef.current = { ...current, x, y }
    setDrag({ title: current.title, x, y })
    setDropPoint(resolveDropPoint(x, y))
  }, [resolveDropPoint])

  /** 把被拖动的文稿移动到目标行之前或之后。 */
  const reorderDocuments = useCallback(
    (documentId: string, targetId: string, before: boolean) => {
      const list = listRef.current
      if (!list) return
      const rows = [...list.querySelectorAll<HTMLElement>('[data-drop-kind="row"]')]
      const order = rows
        .map((row) => row.dataset.dropId)
        .filter((id): id is string => Boolean(id))
      const fromIndex = order.indexOf(documentId)
      if (fromIndex === -1 || !order.includes(targetId)) return

      const moved = order[fromIndex]
      if (!moved) return
      const without = order.filter((id) => id !== moved)
      const insertAt = without.indexOf(targetId) + (before ? 0 : 1)
      without.splice(insertAt, 0, moved)
      onReorderDocuments(without)
    },
    [onReorderDocuments],
  )

  const handleDragEnd = useCallback(
    (x: number, y: number, moved: boolean) => {
      const current = dragStateRef.current
      dragStateRef.current = null
      setDrag(null)
      const point = moved ? resolveDropPoint(x, y) : null
      setDropPoint(null)
      if (!current || !point) return

      if (point.kind === 'folder' || point.kind === 'breadcrumb') {
        const target = point.id === '' ? null : point.id
        onMoveDocument(current.docId, target)
        return
      }

      // 落到另一行上时按前后顺序插入，实现列表内拖拽调序。
      if (point.kind === 'row' && point.id && point.id !== current.docId) {
        reorderDocuments(current.docId, point.id, point.before)
      }
    },
    [onMoveDocument, reorderDocuments, resolveDropPoint],
  )

  return (
    <div className="sidebar-panel docs-panel">
      <DocBreadcrumb
        path={path}
        dropFolderId={dropPoint?.kind === 'breadcrumb' ? dropPoint.id : null}
        onNavigate={setFolderId}
        onCreateFolder={() => setCreating(true)}
        onCreateDocument={() => onNewDocument(folderId)}
      />

      {creating && (
        <form
          className="doc-folder-create"
          onSubmit={(event) => {
            event.preventDefault()
            submitFolder()
          }}
        >
          <input
            className="doc-folder-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={submitFolder}
            placeholder="文件夹名称"
            aria-label="新文件夹的名称"
            autoFocus
          />
        </form>
      )}

      <DocTagBar tags={tagCounts} selected={selectedTags} onToggle={toggleTag} onClear={() => setSelectedTags([])} />

      <div className="doc-list" ref={listRef}>
        {childFolders.map((folder) => (
          <DocFolderRow
            key={folder.id}
            folder={folder}
            count={counts.get(folder.id) ?? 0}
            isDropTarget={dropPoint?.kind === 'folder' && dropPoint.id === folder.id}
            onOpen={() => setFolderId(folder.id)}
            onRename={(next) => onRenameFolder(folder.id, next)}
            onDelete={() => setPendingFolder(folder)}
          />
        ))}
        {visibleDocuments.map((doc) => (
          <DocRow
            key={doc.id}
            doc={doc}
            isActive={doc.id === activeId}
            folderChoices={folderChoices}
            isDropTarget={
              dropPoint?.kind === 'row' && dropPoint.id === doc.id
                ? dropPoint.before
                  ? 'before'
                  : 'after'
                : null
            }
            onSelect={() => onSelectDocument(doc.id)}
            onDelete={() => setPendingDocument(doc)}
            onMove={(target) => onMoveDocument(doc.id, target)}
            onRemoveTag={(tag) => onRemoveTag(doc.id, tag)}
            onOpenTagPicker={openTagPicker}
            onDragStart={handleDragStart}
            onDragMove={handleDragMove}
            onDragEnd={handleDragEnd}
          />
        ))}
        {childFolders.length === 0 && visibleDocuments.length === 0 && (
          <EmptyState kind="empty">
            {selectedTags.length > 0 ? '没有带这些标签的文稿' : '这一层还没有文稿'}
          </EmptyState>
        )}
      </div>

      {/* 拖拽时跟随指针的幽灵卡片。 */}
      {drag && (
        <div className="doc-drag-ghost" style={{ left: drag.x, top: drag.y }}>
          <span className="doc-drag-ghost-title">{drag.title}</span>
          <span className="doc-drag-ghost-hint">拖到文件夹或列表位置松手</span>
        </div>
      )}

      {tagPicker && (
        <TagPicker
          anchor={tagPicker.anchor}
          current={documents.find((doc) => doc.id === tagPicker.docId)?.tags ?? []}
          available={allTags}
          onToggle={toggleDocTag}
          onClose={() => setTagPicker(null)}
        />
      )}

      <ConfirmDialog
        open={pendingFolder !== null}
        title={`删除文件夹「${pendingFolder?.name ?? ''}」？`}
        description={
          pendingFolderCount > 0
            ? `文件夹里 ${pendingFolderCount} 篇文稿会移到上一层，文稿本身不会删除。`
            : '文件夹里的内容会移到上一层。'
        }
        confirmLabel="删除文件夹"
        onConfirm={() => {
          if (pendingFolder) onDeleteFolder(pendingFolder.id)
          setPendingFolder(null)
        }}
        onCancel={() => setPendingFolder(null)}
      />

      <ConfirmDialog
        open={pendingDocument !== null}
        title={`删除「${pendingDocument?.title || '未命名文稿'}」？`}
        description="正文与卡片引用会一并移除，此操作不可撤销。"
        confirmLabel="删除文稿"
        onConfirm={() => {
          if (pendingDocument) onDeleteDocument(pendingDocument.id)
          setPendingDocument(null)
        }}
        onCancel={() => setPendingDocument(null)}
      />
    </div>
  )
}
