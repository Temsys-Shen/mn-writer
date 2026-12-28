import type { JSONContent } from '@tiptap/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { EMPTY_DOC } from '../lib/document'
import { sameContent } from '../lib/contentEqual'
import {
  createId,
  loadActiveId,
  loadDocuments,
  persistActiveId,
  persistDocuments,
  reloadStorage,
} from '../lib/storage'
import { hostOn } from '../mn/host'
import type { WriterDocument } from '../types'

export type SaveState = 'saved' | 'saving' | 'idle' | 'error'

function uniqueTitle(documents: WriterDocument[], title: string): string {
  const titles = new Set(documents.map((document) => document.title))
  if (!titles.has(title)) return title
  let index = 2
  while (titles.has(`${title}（${index}）`)) index += 1
  return `${title}（${index}）`
}

export function useWriterDocuments(onStorageFailure: () => void) {
  const [documents, setDocuments] = useState<WriterDocument[]>(() => loadDocuments())
  const [activeId, setActiveId] = useState<string>(() => loadActiveId(loadDocuments()))
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const documentsRef = useRef(documents)
  const saveTimer = useRef<number | null>(null)
  const pendingContent = useRef<JSONContent | null>(null)
  const storageWarned = useRef(false)
  /** 已写入存储的文稿集合，用于判断内存状态与存储是否一致。 */
  const persistedRef = useRef<string>(JSON.stringify(documents))

  useEffect(() => {
    documentsRef.current = documents
  }, [documents])

  /** 把当前文稿集合写入存储，并记录写入后的快照。 */
  const persistCurrent = useCallback((): boolean => {
    const ok = persistDocuments(documentsRef.current)
    if (ok) persistedRef.current = JSON.stringify(documentsRef.current)
    return ok
  }, [])

  /** 判断内存里的文稿集合与存储是否存在差异。 */
  const persistNeeded = useCallback((): boolean => {
    return persistedRef.current !== JSON.stringify(documentsRef.current)
  }, [])

  const activeDocument = documents.find((doc) => doc.id === activeId) ?? documents[0]
  const activeDocumentId = activeDocument?.id ?? ''

  const getDocument = useCallback(
    (id: string) => documentsRef.current.find((doc) => doc.id === id),
    [],
  )

  const notifyStorageFailure = useCallback(() => {
    setSaveState('error')
    if (storageWarned.current) return
    storageWarned.current = true
    onStorageFailure()
  }, [onStorageFailure])

  const commitContent = useCallback(
    (content: JSONContent): boolean => {
      if (!activeDocumentId) return false
      const current = documentsRef.current.find((doc) => doc.id === activeDocumentId)
      // 内容没有变化时不写盘，也不改动修改时间。
      if (current && sameContent(current.content, content)) {
        storageWarned.current = false
        setSaveState('saved')
        return true
      }
      const next = documentsRef.current.map((doc) =>
        doc.id === activeDocumentId ? { ...doc, content, updatedAt: Date.now() } : doc,
      )
      documentsRef.current = next
      setDocuments(next)
      if (persistCurrent()) {
        storageWarned.current = false
        setSaveState('saved')
        return true
      } else {
        notifyStorageFailure()
        return false
      }
    },
    [activeDocumentId, notifyStorageFailure, persistCurrent],
  )

  const flushSave = useCallback(() => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    const content = pendingContent.current
    if (content && activeDocumentId) {
      pendingContent.current = null
      return commitContent(content)
    }
    // 没有待写内容时只确认存储可用，不重复写盘。
    if (!persistNeeded()) {
      storageWarned.current = false
      setSaveState('saved')
      return true
    }
    if (persistCurrent()) {
      storageWarned.current = false
      setSaveState('saved')
      return true
    }
    notifyStorageFailure()
    return false
  }, [activeDocumentId, commitContent, notifyStorageFailure, persistCurrent, persistNeeded])

  const scheduleSave = useCallback(
    (content: JSONContent, quiet = false) => {
      pendingContent.current = content
      if (!quiet) setSaveState('saving')
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = null
        const next = pendingContent.current
        if (!next || !activeDocumentId) return
        pendingContent.current = null
        commitContent(next)
      }, 500)
    },
    [activeDocumentId, commitContent],
  )

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (persistCurrent()) {
        storageWarned.current = false
        setSaveState((current) => (current === 'error' ? 'saved' : current))
        return
      }
      notifyStorageFailure()
    }, 250)
    return () => window.clearTimeout(timer)
  }, [documents, notifyStorageFailure, persistCurrent])

  useEffect(() => {
    const persistNow = () => {
      const content = pendingContent.current
      let snapshot = documentsRef.current
      if (content && activeDocumentId) {
        snapshot = snapshot.map((doc) =>
          doc.id === activeDocumentId ? { ...doc, content, updatedAt: Date.now() } : doc,
        )
        documentsRef.current = snapshot
        pendingContent.current = null
      }
      if (persistNeeded()) persistCurrent()
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') persistNow()
    }
    window.addEventListener('beforeunload', persistNow)
    window.addEventListener('pagehide', persistNow)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('beforeunload', persistNow)
      window.removeEventListener('pagehide', persistNow)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [activeDocumentId, persistCurrent, persistNeeded])

  const selectDocument = useCallback(
    (id: string) => {
      flushSave()
      setActiveId(id)
      persistActiveId(id)
    },
    [flushSave],
  )

  const addDocument = useCallback(
    (title: string, content: JSONContent, folderId: string | null = null) => {
    flushSave()
    const now = Date.now()
    const doc: WriterDocument = {
      id: createId('doc'),
      title,
      content,
      createdAt: now,
      updatedAt: now,
      folderId,
      tags: [],
    }
    const next = [doc, ...documentsRef.current]
    documentsRef.current = next
    setDocuments(next)
    setActiveId(doc.id)
    persistActiveId(doc.id)
    return doc
    },
    [flushSave],
  )

  /** 整体改写文稿集合，供归类这类批量改动使用。 */
  const updateDocuments = useCallback(
    (updater: (documents: WriterDocument[]) => WriterDocument[]) => {
      const next = updater(documentsRef.current)
      if (next === documentsRef.current) return
      documentsRef.current = next
      setDocuments(next)
    },
    [],
  )

  /** 改写一份文稿的属性，不触碰正文。 */
  const updateDocument = useCallback(
    (id: string, patch: Partial<WriterDocument>) => {
      updateDocuments((documents) =>
        documents.map((doc) => (doc.id === id ? { ...doc, ...patch } : doc)),
      )
    },
    [updateDocuments],
  )

  const newDocument = useCallback((folderId: string | null = null) => {
    return addDocument('未命名文稿', EMPTY_DOC, folderId)
  }, [addDocument])

  const importDocument = useCallback(
    (title: string, content: JSONContent) => {
      return addDocument(uniqueTitle(documentsRef.current, title), content)
    },
    [addDocument],
  )

  const deleteDocument = useCallback(
    (id: string) => {
      if (!documentsRef.current.some((doc) => doc.id === id)) return
      flushSave()
      const remaining = documentsRef.current.filter((doc) => doc.id !== id)
      documentsRef.current = remaining
      setDocuments(remaining)
      if (id !== activeId) return
      // 删掉当前文稿时改选剩下的第一份；一份不剩时清空当前选择，正文回到空白。
      const nextActive = remaining[0]
      setActiveId(nextActive?.id ?? '')
      persistActiveId(nextActive?.id ?? '')
    },
    [activeId, flushSave],
  )

  const renameDocument = useCallback(
    (title: string) => {
      const next = documentsRef.current.map((doc) =>
        doc.id === activeId ? { ...doc, title, updatedAt: Date.now() } : doc,
      )
      documentsRef.current = next
      setDocuments(next)
    },
    [activeId],
  )

  /** 记录卡片最近一次进入正文的时间。 */
  const recordCardUsage = useCallback(
    (cardId: string) => {
      if (!activeDocumentId || !cardId) return
      const now = Date.now()
      const next = documentsRef.current.map((doc) => {
        if (doc.id !== activeDocumentId) return doc
        return { ...doc, cardUsage: { ...(doc.cardUsage ?? {}), [cardId]: now } }
      })
      documentsRef.current = next
      setDocuments(next)
    },
    [activeDocumentId],
  )

  /** 记录作者对检索结果的判断。 */
  const setCardFeedback = useCallback(
    (cardId: string, value: 1 | -1 | undefined) => {
      if (!activeDocumentId || !cardId) return
      const next = documentsRef.current.map((doc) => {
        if (doc.id !== activeDocumentId) return doc
        const feedback = { ...(doc.cardFeedback ?? {}) }
        if (value === undefined) delete feedback[cardId]
        else feedback[cardId] = value
        return { ...doc, cardFeedback: feedback }
      })
      documentsRef.current = next
      setDocuments(next)
    },
    [activeDocumentId],
  )

  /**
   * 重新读取另一侧改过的文稿。
   *
   * 浮动窗口与脑图区视图是两份页面。另一侧保存之后，
   * 本侧要重新读取，否则界面停在旧内容，
   * 下次保存时还会用旧内容覆盖对方的修改。
   */
  const reload = useCallback(() => {
    // 本侧还有没写盘的内容时先写盘，避免重读把刚写的丢掉。
    const content = pendingContent.current
    if (content && activeDocumentId) {
      pendingContent.current = null
      commitContent(content)
    }
    void reloadStorage().then(() => {
      const next = loadDocuments()
      documentsRef.current = next
      persistedRef.current = JSON.stringify(next)
      setDocuments(next)
      setActiveId((current) => (next.some((doc) => doc.id === current) ? current : (next[0]?.id ?? '')))
    })
  }, [activeDocumentId, commitContent])

  // 另一侧保存之后，原生层会通知本侧重读。
  useEffect(() => {
    return hostOn('documents-changed', () => reload())
  }, [reload])

  return {
    documents,
    activeId,
    activeDocument,
    activeDocumentId,
    getDocument,
    saveState,
    flushSave,
    scheduleSave,
    reload,
    selectDocument,
    newDocument,
    updateDocument,
    updateDocuments,
    importDocument,
    deleteDocument,
    renameDocument,
    recordCardUsage,
    setCardFeedback,
  }
}
