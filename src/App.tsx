import type { Editor, JSONContent } from '@tiptap/core'
import { EditorContent, useEditorState } from '@tiptap/react'
import { Square } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { BubbleToolbar } from './components/BubbleToolbar'
import { CardPicker } from './components/CardPicker'
import { CrossRefPicker } from './components/CrossRefPicker'
import { FootnoteDialog } from './components/FootnoteDialog'
import { ParagraphSurface } from './components/ParagraphSurface'
import { RelatedCardsDialog } from './components/RelatedCardsDialog'
import { ResizeGrip } from './components/ResizeGrip'
import { Sidebar } from './components/Sidebar'
import { TopBar } from './components/TopBar'
import { StatsPanel } from './components/StatsPanel'
import { citationPluginKey, selectCitation } from './editor/citationPlugin'
import { setCitationCards } from './editor/citationRegistry'
import { createExtensions } from './editor/extensions'
import { registerSlashActions, slashActions } from './editor/slashActions'
import { useDocumentInsertions } from './hooks/useDocumentInsertions'
import { useDocumentExport } from './hooks/useDocumentExport'
import { useDocumentOrganizer } from './hooks/useDocumentOrganizer'
import { useCardLibrary } from './hooks/useCardLibrary'
import { useCardRefresh } from './hooks/useCardRefresh'
import { useCardFocus } from './hooks/useCardFocus'
import { useCardInsertion } from './hooks/useCardInsertion'
import { useEditorDerivedState } from './hooks/useEditorDerivedState'
import { useKnowledge } from './hooks/useKnowledge'
import { useLibraryActions } from './hooks/useLibraryActions'
import { useWritingEvidence } from './hooks/useWritingEvidence'
import { useSelectedCardIds } from './hooks/useSelectedCardId'
import { useWriterDocuments } from './hooks/useWriterDocuments'
import { useWriterEditor } from './hooks/useWriterEditor'
import { useSnapshotSync } from './hooks/useSnapshotSync'
import { useSurface } from './hooks/useSurface'
import { useDropFeedback } from './hooks/useDropFeedback'
import { useHints } from './hooks/useHints'
import { useSurfaceGuard } from './hooks/useSurfaceGuard'
import { useDocumentLoad } from './hooks/useDocumentLoad'
import { useEditorCrossReference } from './hooks/useEditorCrossReference'
import { useEmbeddedKeyboard } from './hooks/useEmbeddedKeyboard'
import { useEmbeddedPanels } from './hooks/useEmbeddedPanels'
import { EmbeddedPanels } from './components/EmbeddedPanels'
import { getCardViewMode, setCardViewMode, subscribeCardView } from './lib/cardView'
import { cardFeedbackMap, nextFeedback } from './lib/cardFeedback'
import { cardUsageMap } from './lib/cardUsage'
import { buildClaimIndex } from './lib/claims'
import { EMPTY_CITATION_INDEX, type CitationEntry } from './lib/citationIndex'
import { knowledgeCountMap } from './lib/knowledge'
import { EMPTY_DOC } from './lib/document'
import { pinSelectedCards } from './lib/cardOrder'
import { filterCards } from './lib/cardSearch'
import { jumpToOutline, jumpToPosition } from './lib/outline'
import { subscribeRelatedCards } from './lib/relatedCardsEvent'
import { usePanelSizeRestore } from './hooks/usePanelSizeRestore'
import { useWriterShortcuts } from './hooks/useWriterShortcuts'
import { useIdleValue } from './hooks/useThrottledValue'
import { useWriterTheme } from './hooks/useWriterTheme'
import { isCompactLayout, watchCompactLayout } from './lib/layout'
import { getAdapter } from './mn'
import { usePushedCards } from './mn/usePushedCards'
import type { MnCard, OutlineItem } from './types'

export default function App() {
  const [theme, setTheme] = useWriterTheme()
  const [sidebarOpen, setSidebarOpen] = useState(() => !isCompactLayout())
  const [sidebarTab, setSidebarTab] = useState<'docs' | 'cards' | 'related' | 'outline'>('cards')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [cardQuery, setCardQuery] = useState('')
  const { hint: toastHint, pending: pendingHint, setToast, setPending: setPendingHint } = useHints()
  const [relatedTarget, setRelatedTarget] = useState<MnCard | null>(null)

  const adapter = useMemo(() => getAdapter(), [])
  // 嵌入形态下原生层把读好的卡片推过来，页面不必发起协议跳转。
  usePushedCards()
  // 形态切换会打开另一份页面，切换前要把本侧没写盘的内容写盘。
  const { guard: guardSurface, bind: bindFlushSave } = useSurfaceGuard()
  const surface = useSurface(guardSurface)
  const panels = useEmbeddedPanels()
  usePanelSizeRestore()
  const cardView = useSyncExternalStore(subscribeCardView, getCardViewMode, getCardViewMode)
  const connection = useSyncExternalStore(
    adapter.subscribeConnection,
    adapter.getConnection,
    adapter.getConnection,
  )
  const handleStorageFailure = useCallback(() => {
    setToast('本地存储不可用，请导出 JSON 备份')
  }, [setToast])
  const {
    documents,
    activeId,
    activeDocument,
    activeDocumentId,
    getDocument,
    saveState,
    flushSave,
    scheduleSave,
    selectDocument,
    newDocument,
    importDocument,
    deleteDocument,
    renameDocument,
    recordCardUsage,
    setCardFeedback,
    updateDocuments,
  } = useWriterDocuments(handleStorageFailure)

  /** 文件夹与标签的归类操作。 */
  const organizer = useDocumentOrganizer({ onUpdateDocuments: updateDocuments, onStorageFailure: handleStorageFailure })

  const scheduleSaveRef = useRef<(content: JSONContent, quiet?: boolean) => void>(() => undefined)
  useEffect(() => {
    scheduleSaveRef.current = scheduleSave
    bindFlushSave(flushSave)
  }, [bindFlushSave, flushSave, scheduleSave])

  /** 卡片在历次写作中的使用记录。 */
  const { store: knowledge, record: recordKnowledge } = useKnowledge()

  // 编辑器实例在文稿之间重建，拖拽插入时通过引用读取最新的记录函数。
  const recordCardUseRef = useRef<(cardId: string) => void>(() => undefined)
  useEffect(() => {
    recordCardUseRef.current = (cardId: string) => {
      recordCardUsage(cardId)
      recordKnowledge(cardId, activeDocumentId, activeDocument?.title ?? '')
    }
  }, [activeDocument?.title, activeDocumentId, recordCardUsage, recordKnowledge])

  // 记录侧栏是否由宽度变化收起，用户主动关闭侧栏时不在恢复范围内。
  const autoClosedRef = useRef(false)

  const scheduleDerivedStateRef = useRef<(current: Editor) => void>(() => undefined)

  const extensions = useMemo(
    () =>
      createExtensions({
        onInsertCard: () => slashActions().insertCard(),
        onInsertFootnote: () => slashActions().insertFootnote(),
        onInsertCrossRef: () => slashActions().insertCrossRef(),
      }),
    [],
  )

  // 编辑器实例随文稿一起重建，理由见 useWriterEditor。
  const editorDocumentId = activeId

  const { onDropCard: handleDropCard, onDropExcerpt: handleDropExcerpt } = useDropFeedback({
    onRecordUse: (cardId) => recordCardUseRef.current(cardId),
    onToast: setToast,
  })

  const handleEditorUpdate = useCallback((current: Editor) => {
    scheduleSaveRef.current(current.getJSON(), !current.isFocused)
    scheduleDerivedStateRef.current(current)
  }, [])

  const editor = useWriterEditor({
    extensions,
    content: activeDocument?.content ?? EMPTY_DOC,
    documentId: editorDocumentId,
    editable: Boolean(activeDocument),
    onDropCard: handleDropCard,
    onDropExcerpt: handleDropExcerpt,
    onDropPending: setPendingHint,
    onDropError: (message) => setToast(message),
    onUpdate: handleEditorUpdate,
  })

  const {
    outline,
    insertedCounts,
    glossary,
    coverage,
    claims,
    syncDerivedState,
    scheduleDerivedState,
  } = useEditorDerivedState(editor)
  useEffect(() => {
    scheduleDerivedStateRef.current = scheduleDerivedState
  }, [scheduleDerivedState])

  const { crossRefTargets, stats } = useEditorCrossReference(editor)

  const {
    crossRefOpen,
    setCrossRefOpen,
    footnoteRequest,
    insertFootnote,
    requestFootnote,
    insertCrossRef,
  } = useDocumentInsertions(editor, setToast)

  useEffect(() => {
    registerSlashActions({
      insertCard: () => setPickerOpen(true),
      insertFootnote: requestFootnote,
      insertCrossRef: () => setCrossRefOpen(true),
    })
  }, [requestFootnote, setCrossRefOpen])

  /** 装载当前文稿的正文。 */
  const loadedRevision = useDocumentLoad({
    editor,
    activeId,
    getDocument,
    syncDerivedState,
  })

  /** 学习集里的卡片。 */
  const {
    cards: allCards,
    loading: loadingCards,
    ensureCards,
    refresh: refreshCards,
  } = useCardLibrary(adapter)

  /**
   * 索引的输入。
   *
   * 详情按批到达，每批都重建相关度、概念与联想三份索引会拖垮界面。
   * 索引的输入因此等到页面空闲时再放行，
   * 卡片一批批到达也不会在主线程上连续重建。
   * 骨架阶段就用标题与预览参与检索，相关面板在详情读完前照样有内容。
   */
  const indexCards = useIdleValue(allCards, 800)

  /** 旧快照里的假标题按学习集里的真实标题补齐。 */
  useSnapshotSync({ editor, cards: indexCards, revision: loadedRevision })

  useEffect(() => {
    const unwatch = watchCompactLayout((compact) => {
      if (compact) {
        autoClosedRef.current = true
        setSidebarOpen(false)
        return
      }
      if (autoClosedRef.current) {
        autoClosedRef.current = false
        setSidebarOpen(true)
      }
    })
    return unwatch
  }, [])

  const selectedCardIds = useSelectedCardIds(!focusMode && connection.state === 'connected')

  const cards = useMemo(
    () => pinSelectedCards(filterCards(allCards, cardQuery), selectedCardIds),
    [allCards, cardQuery, selectedCardIds],
  )

  /** 正文里已经插入的卡片不再作为证据提示。 */
  const insertedCardIds = useMemo(() => new Set(insertedCounts.keys()), [insertedCounts])

  /** 当前文稿里卡片的使用痕迹。 */
  const usage = useMemo(() => cardUsageMap(activeDocument), [activeDocument])

  /** 当前文稿里作者对检索结果的判断。 */
  const feedback = useMemo(() => cardFeedbackMap(activeDocument), [activeDocument])
  const usageCounts = useMemo(() => knowledgeCountMap(knowledge), [knowledge])

  /** 引用与学习集卡片的对应关系由插件维护，界面层从插件状态读取。 */
  useEffect(() => {
    setCitationCards(indexCards)
    if (!editor) return
    editor.view.dispatch(editor.state.tr.setMeta(citationPluginKey, {}))
  }, [indexCards, editor])

  const citationIndex = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return EMPTY_CITATION_INDEX
      return citationPluginKey.getState(current.state)?.index ?? EMPTY_CITATION_INDEX
    },
    equalityFn: (left, right) => left === right,
  })

  /** 写作当下浮现的相关卡片，以及证据条与助手共用的证据。 */
  const {
    context,
    hits: relatedHits,
    associations,
    evidence: evidenceHits,
    suggest,
  } = useWritingEvidence(editor, indexCards, insertedCardIds, {
    feedback,
    usage: usageCounts,
    citationIndex,
  })

  const handleSelectCitation = useCallback(
    (entry: CitationEntry) => {
      if (!editor) return
      selectCitation(editor, entry)
    },
    [editor],
  )

  /** 缺少证据的断言索引，供大纲面板显示与定位。 */
  const claimIndex = useMemo(() => buildClaimIndex(claims), [claims])

  const handleFeedback = useCallback(
    (cardId: string, value: 1 | -1) => {
      setCardFeedback(cardId, nextFeedback(feedback.get(cardId), value))
    },
    [feedback, setCardFeedback],
  )

  useEffect(() => subscribeRelatedCards(setRelatedTarget), [])
  const recordUse = useCallback((cardId: string) => {
    recordCardUseRef.current(cardId)
  }, [])

  const finishInsertion = useCallback(() => {
    setPickerOpen(false)
    if (isCompactLayout()) setSidebarOpen(false)
  }, [])

  const insertCard = useCardInsertion({
    editor,
    onToast: setToast,
    onRecordUse: recordUse,
    onSync: syncDerivedState,
    onInserted: finishInsertion,
  })

  /** 资料库检索与资料库材料的相关操作。 */
  const { library, onSearchLibrary, onFocusNote, onInsertNote, onOpenDocument } =
    useLibraryActions({ adapter, insertCard, onToast: setToast })

  useEffect(() => {
    // 斜杠菜单请求插入脚注时执行插入。
    if (footnoteRequest === 0) return
    insertFootnote()
  }, [footnoteRequest, insertFootnote])

  /** 刷新正文内全部卡片内容，同时重新读取侧栏卡片列表。 */
  const { refreshing, refreshAllCards } = useCardRefresh({
    editor,
    adapter,
    documentId: activeDocumentId,
    onRefreshed: refreshCards,
    onToast: setToast,
    syncDerivedState,
  })

  const handleSelectDocument = useCallback(
    (id: string) => {
      selectDocument(id)
      if (isCompactLayout()) setSidebarOpen(false)
    },
    [selectDocument],
  )

  const toggleCardView = useCallback(() => {
    setCardViewMode(getCardViewMode() === 'compact' ? 'full' : 'compact')
  }, [])

  const selectOutline = useCallback(
    (item: OutlineItem) => {
      if (!editor) return
      const target = claimIndex.targets.get(item.id)
      if (target === undefined) {
        jumpToOutline(editor, item)
      } else {
        jumpToPosition(editor, target)
      }
      if (isCompactLayout()) setSidebarOpen(false)
    },
    [editor, claimIndex.targets],
  )

  const { copyMarkdown, downloadMarkdown, downloadJson, importJson } = useDocumentExport({
    editor,
    title: activeDocument?.title ?? '',
    onToast: setToast,
    importDocument,
  })

  useWriterShortcuts({
    pickerOpen,
    focusMode,
    onOpenPicker: () => setPickerOpen(true),
    onToggleFocus: () => setFocusMode((value) => !value),
    onToggleSurface: surface.toggle,
    onSave: () => {
      setToast(flushSave() ? '文稿已保存到本地' : '保存失败，请导出 JSON 备份')
    },
  })

  // 嵌入脑图区时把键盘事件留在页面里，避免透传到下层脑图。
  useEmbeddedKeyboard(surface.mode === 'embedded')

  /** 在 MarginNote 的脑图里定位到指定卡片。 */
  const focusCard = useCardFocus(adapter, setToast)

  const embedded = surface.mode === 'embedded'



    /** 顶栏。两种形态共用。 */
  const topbarContent = (
    <TopBar
        compact={embedded}
        title={activeDocument?.title ?? ''}
        onTitleChange={renameDocument}
        hasDocument={Boolean(activeDocument)}
        saveState={saveState}
        editor={editor}
        theme={theme}
        cardView={cardView}
        hasCards={insertedCounts.size > 0}
        sidebarOpen={embedded ? panels.expanded === 'sidebar' : sidebarOpen}
        onToggleSidebar={() => {
          autoClosedRef.current = false
          if (embedded) {
            panels.toggle('sidebar')
            return
          }
          setSidebarOpen((value) => !value)
        }}
        onOpenPicker={() => setPickerOpen(true)}
        onToggleFocus={() => setFocusMode((value) => !value)}
        onToggleCardView={toggleCardView}
        onThemeChange={setTheme}
        onCopyMarkdown={copyMarkdown}
        onDownloadMarkdown={downloadMarkdown}
        onDownloadJson={downloadJson}
        onImportJson={importJson}
        onOpenStats={() => setStatsOpen(true)}
        surface={surface}
        refreshing={refreshing}
        onRefreshCards={() => void refreshAllCards()}
    />
  )

  const sidebarContent = (
    <Sidebar
      tab={sidebarTab}
      onTabChange={setSidebarTab}
      documents={documents}
      activeId={activeId}
      cards={cards}
      insertedCounts={insertedCounts}
      cardQuery={cardQuery}
      loadingCards={loadingCards}
      outline={outline}
      coverage={coverage}
      claimCounts={claimIndex.counts}
      claimTotal={claimIndex.total}
      connection={connection}
      onRetryConnection={() => void refreshCards()}
      onSelectDocument={handleSelectDocument}
      onNewDocument={newDocument}
      onDeleteDocument={deleteDocument}
      organizer={organizer}
      onCardQuery={setCardQuery}
      onInsertCard={insertCard}
      onSelectOutline={selectOutline}
      onClose={() => (embedded ? panels.collapseAll() : setSidebarOpen(false))}
      selectedCardIds={selectedCardIds}
      context={context}
      relatedHits={relatedHits}
      associations={associations}
      citationIndex={citationIndex}
      cardUsage={usage}
      knowledge={knowledge}
      cardFeedback={feedback}
      glossary={glossary}
      library={library}
      suggest={suggest}
      onFocusCard={focusCard}
      onSearchLibrary={onSearchLibrary}
      onFocusNote={onFocusNote}
      onInsertNote={onInsertNote}
      onOpenDocument={onOpenDocument}
      onSelectCitation={handleSelectCitation}
      onEnsureCards={ensureCards}
    />
  )



  /** 形态未确定时不渲染具体布局，避免出现浮动窗口与嵌入形态交替闪烁的中间状态。 */
  if (!surface.ready) {
    return (
      <div className="app-boot" role="status" aria-live="polite" aria-label="正在准备MN Writer">
        <span className="app-boot-spinner" aria-hidden="true" />
      </div>
    )
  }
  return (
    <div className={`app${sidebarOpen ? '' : ' sidebar-closed'}${focusMode ? ' is-focus' : ''}`}>
      {sidebarOpen && !embedded && (
        <>
          {sidebarContent}
          <button
            type="button"
            className="sidebar-backdrop"
            aria-hidden="true"
            tabIndex={-1}
            onClick={() => setSidebarOpen(false)}
          />
        </>
      )}

      {embedded && !focusMode && (
        <EmbeddedPanels
          expanded={panels.expanded}
          onCycle={panels.cycle}
          topbar={topbarContent}
          sidebar={sidebarContent}
        />
      )}
      <main className="main">
        {!focusMode && !embedded && topbarContent}

        <div className="editor-scroll">
          <div className="editor-column">
            <EditorContent editor={editor} />
          </div>
        </div>

        {focusMode && (
          <button
            type="button"
            className="focus-exit"
            onClick={() => setFocusMode(false)}
            title="退出专注（Esc）"
            aria-label="退出专注"
          >
            <Square size={14} strokeWidth={1.8} />
            退出专注
          </button>
        )}
      </main>

      {editor && !focusMode && <BubbleToolbar editor={editor} />}

      <ParagraphSurface
        editor={editor}
        hits={evidenceHits}
        usage={usage}
        knowledge={knowledge}
        documentId={activeDocumentId}
        feedback={feedback}
        onInsert={insertCard}
        onFocus={focusCard}
        onFeedback={handleFeedback}
        onSearchLibrary={onSearchLibrary}
      />

      <CardPicker
        open={pickerOpen}
        cards={allCards}
        insertedCounts={insertedCounts}
        loading={loadingCards}
        onClose={() => setPickerOpen(false)}
        onInsert={insertCard}
        selectedCardIds={selectedCardIds}
        onEnsureCards={ensureCards}
      />

      <CrossRefPicker
        open={crossRefOpen}
        targets={crossRefTargets}
        onClose={() => setCrossRefOpen(false)}
        onInsert={insertCrossRef}
      />

      <StatsPanel open={statsOpen} stats={stats} onClose={() => setStatsOpen(false)} />

      <RelatedCardsDialog
        card={relatedTarget}
        cards={allCards}
        key={relatedTarget?.id ?? 'related-cards'}
        onClose={() => setRelatedTarget(null)}
        onInsert={insertCard}
        onFocus={focusCard}
      />

      <FootnoteDialog />

      {pendingHint && <div className="toast is-pending">{pendingHint}</div>}
      {toastHint && <div className="toast">{toastHint}</div>}

      {!embedded && <ResizeGrip />}
    </div>
  )
}
