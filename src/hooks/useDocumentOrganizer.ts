/**
 * 文稿归类。
 *
 * 文件夹单独保存，文稿只记所属文件夹与标签。
 * 删除文件夹时，其下的子文件夹与文稿一并提到上一层，文稿不会丢。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { createId, loadFolders, persistFolders } from '../lib/storage'
import { hostOn } from '../mn/host'
import type { WriterDocument, WriterFolder } from '../types'

interface OrganizerOptions {
  /** 改写文稿集合。 */
  onUpdateDocuments: (updater: (documents: WriterDocument[]) => WriterDocument[]) => void
  /** 存储不可用时提示作者。 */
  onStorageFailure: () => void
}

export interface DocumentOrganizer {
  /** 全部文件夹。 */
  folders: WriterFolder[]
  /** 新建文件夹。 */
  createFolder: (name: string, parentId: string | null) => void
  /** 重命名文件夹。 */
  renameFolder: (id: string, name: string) => void
  /** 删除文件夹，其下的内容提到上一层。 */
  deleteFolder: (id: string) => void
  /** 把文稿放进文件夹，传空值表示移出文件夹。 */
  moveDocument: (documentId: string, folderId: string | null) => void
  /** 给文稿加标签。 */
  addTag: (documentId: string, tag: string) => void
  /** 去掉文稿上的一个标签。 */
  removeTag: (documentId: string, tag: string) => void
  /** 按给定顺序重排文稿，列表内拖拽调序时使用。 */
  reorderDocuments: (documentIds: string[]) => void
}

/** 一个文件夹连同它下面所有子文件夹的标识。 */
function subtreeIds(folders: WriterFolder[], root: string): Set<string> {
  const ids = new Set<string>([root])
  let grew = true
  while (grew) {
    grew = false
    for (const folder of folders) {
      if (ids.has(folder.id)) continue
      if (folder.parentId && ids.has(folder.parentId)) {
        ids.add(folder.id)
        grew = true
      }
    }
  }
  return ids
}

export function useDocumentOrganizer({
  onUpdateDocuments,
  onStorageFailure,
}: OrganizerOptions): DocumentOrganizer {
  const [folders, setFolders] = useState<WriterFolder[]>(() => loadFolders())
  const foldersRef = useRef(folders)

  useEffect(() => {
    foldersRef.current = folders
  }, [folders])

  const commit = useCallback(
    (next: WriterFolder[]) => {
      foldersRef.current = next
      setFolders(next)
      if (!persistFolders(next)) onStorageFailure()
    },
    [onStorageFailure],
  )

  // 另一侧形态保存过文件夹之后，本侧要重新读取。
  useEffect(
    () =>
      hostOn('documents-changed', () => {
        const next = loadFolders()
        foldersRef.current = next
        setFolders(next)
      }),
    [],
  )

  const createFolder = useCallback(
    (name: string, parentId: string | null) => {
      const trimmed = name.trim()
      if (!trimmed) return
      const now = Date.now()
      commit([
        ...foldersRef.current,
        { id: createId('folder'), name: trimmed, parentId, createdAt: now, updatedAt: now },
      ])
    },
    [commit],
  )

  const renameFolder = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim()
      if (!trimmed) return
      commit(
        foldersRef.current.map((folder) =>
          folder.id === id ? { ...folder, name: trimmed, updatedAt: Date.now() } : folder,
        ),
      )
    },
    [commit],
  )

  const deleteFolder = useCallback(
    (id: string) => {
      const current = foldersRef.current
      const target = current.find((folder) => folder.id === id)
      if (!target) return
      const removed = subtreeIds(current, id)
      commit(
        current
          .filter((folder) => !removed.has(folder.id))
          .map((folder) =>
            folder.parentId && removed.has(folder.parentId)
              ? { ...folder, parentId: target.parentId }
              : folder,
          ),
      )
      onUpdateDocuments((documents) =>
        documents.map((doc) =>
          doc.folderId && removed.has(doc.folderId)
            ? { ...doc, folderId: target.parentId }
            : doc,
        ),
      )
    },
    [commit, onUpdateDocuments],
  )

  const moveDocument = useCallback(
    (documentId: string, folderId: string | null) => {
      onUpdateDocuments((documents) =>
        documents.map((doc) => (doc.id === documentId ? { ...doc, folderId } : doc)),
      )
    },
    [onUpdateDocuments],
  )

  const addTag = useCallback(
    (documentId: string, tag: string) => {
      const trimmed = tag.trim()
      if (!trimmed) return
      onUpdateDocuments((documents) =>
        documents.map((doc) => {
          if (doc.id !== documentId) return doc
          const tags = doc.tags ?? []
          if (tags.includes(trimmed)) return doc
          return { ...doc, tags: [...tags, trimmed] }
        }),
      )
    },
    [onUpdateDocuments],
  )

  const removeTag = useCallback(
    (documentId: string, tag: string) => {
      onUpdateDocuments((documents) =>
        documents.map((doc) =>
          doc.id === documentId
            ? { ...doc, tags: (doc.tags ?? []).filter((item) => item !== tag) }
            : doc,
        ),
      )
    },
    [onUpdateDocuments],
  )

  const reorderDocuments = useCallback(
    (documentIds: string[]) => {
      onUpdateDocuments((documents) => {
        const position = new Map(documentIds.map((id, index) => [id, index]))
        // 不在给定顺序里的文稿保持在后面，避免拖拽调序时把其他层级的文稿挪走。
        const sorted = [...documents].sort((left, right) => {
          const leftIndex = position.get(left.id)
          const rightIndex = position.get(right.id)
          if (leftIndex === undefined && rightIndex === undefined) return 0
          if (leftIndex === undefined) return 1
          if (rightIndex === undefined) return -1
          return leftIndex - rightIndex
        })
        return sorted
      })
    },
    [onUpdateDocuments],
  )

  return {
    folders,
    createFolder,
    renameFolder,
    deleteFolder,
    moveDocument,
    addTag,
    removeTag,
    reorderDocuments,
  }
}
