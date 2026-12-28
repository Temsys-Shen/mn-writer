import {
  FileText,
  Link2,
  ListTree,
  RefreshCw,
  Search,
  WalletCards,
  X,
} from 'lucide-react'
import { useMemo } from 'react'
import type { DocumentOrganizer } from '../hooks/useDocumentOrganizer'
import type { LibrarySearchState } from '../hooks/useLibrarySearch'
import type { LibrarySuggestState } from '../hooks/useLibrarySuggest'
import type { AssociationHit } from '../lib/associations'
import type { CardFeedbackValue } from '../lib/cardFeedback'
import type { CitationEntry, CitationIndex } from '../lib/citationIndex'
import type { WritingContext } from '../lib/context'
import type { GlossaryTerm } from '../lib/glossary'
import type { KnowledgeStore } from '../lib/knowledge'
import type { RelevanceHit } from '../lib/relevance'
import { CardVirtualList } from './CardVirtualList'
import { DocsPanel } from './docs/DocsPanel'
import { EmptyState } from './EmptyState'
import { SideCardRow } from './SideCardRow'
import type {
  LibraryDocumentHit,
  LibraryNoteHit,
  MnCard,
  MnConnection,
  OutlineItem,
  WriterDocument,
} from '../types'
import { useScrollFade } from '../hooks/useScrollFade'
import { OutlinePanel } from './OutlinePanel'
import { RelatedPanel } from './RelatedPanel'

type SidebarTab = 'docs' | 'cards' | 'related' | 'outline'

interface SidebarProps {
  tab: SidebarTab
  onTabChange: (tab: SidebarTab) => void
  documents: WriterDocument[]
  activeId: string
  cards: MnCard[]
  insertedCounts: Map<string, number>
  cardQuery: string
  loadingCards: boolean
  outline: OutlineItem[]
  coverage: Map<string, number>
  /** 键为节标识，值为该节缺少证据的断言数量。 */
  claimCounts: Map<string, number>
  /** 缺少证据的断言总数。 */
  claimTotal: number
  connection: MnConnection
  onRetryConnection: () => void
  onSelectDocument: (id: string) => void
  onNewDocument: (folderId: string | null) => void
  onDeleteDocument: (id: string) => void
  /** 文件夹与标签的归类操作。 */
  organizer: DocumentOrganizer
  onCardQuery: (query: string) => void
  onInsertCard: (card: MnCard) => void
  onSelectOutline: (item: OutlineItem) => void
  onClose: () => void
  selectedCardIds: string[]
  context: WritingContext | null
  relatedHits: RelevanceHit[]
  associations: AssociationHit[]
  citationIndex: CitationIndex
  cardUsage: Map<string, number>
  knowledge: KnowledgeStore
  cardFeedback: Map<string, CardFeedbackValue>
  glossary: GlossaryTerm[]
  library: LibrarySearchState
  suggest: LibrarySuggestState
  onFocusCard: (card: MnCard) => void
  onSearchLibrary: (query: string) => void
  onFocusNote: (note: LibraryNoteHit) => void
  onInsertNote: (note: LibraryNoteHit) => void
  onOpenDocument: (document: LibraryDocumentHit) => void
  onSelectCitation: (entry: CitationEntry) => void
  /** 卡片行进入视口时按需补齐详情。 */
  onEnsureCards: (ids: string[]) => void
}

interface ConnectionFooter {
  tone: 'idle' | 'error' | 'connecting' | 'mock'
  title: string
  hint: string
  retry: boolean
}

function connectionFooter(connection: MnConnection): ConnectionFooter | null {
  switch (connection.state) {
    case 'connected':
      return connection.truncated
        ? {
            tone: 'idle',
            title: '卡片列表已截断',
            hint: '当前学习集的卡片数量超过读取上限',
            retry: false,
          }
        : null
    case 'empty':
      return {
        tone: 'idle',
        title: '未打开学习集',
        hint: '在 MarginNote 中打开学习集后自动读取卡片',
        retry: false,
      }
    case 'error':
      return {
        tone: 'error',
        title: '无法读取卡片',
        hint: connection.message,
        retry: true,
      }
    case 'connecting':
      return {
        tone: 'connecting',
        title: '正在读取卡片',
        hint: '从 MarginNote 获取当前学习集',
        retry: false,
      }
    default:
      return {
        tone: 'mock',
        title: '演示数据',
        hint: '在 MarginNote 中打开面板后自动读取卡片',
        retry: false,
      }
  }
}

function emptyMessage(connection: MnConnection, query: string): string {
  if (connection.state === 'error') return '连接失败，请点击下方按钮重试'
  if (connection.state === 'empty') return '当前没有打开的学习集'
  return query.trim() ? '没有找到匹配的卡片' : '当前学习集没有卡片'
}

export function Sidebar({
  tab,
  onTabChange,
  documents,
  activeId,
  cards,
  insertedCounts,
  cardQuery,
  loadingCards,
  outline,
  coverage,
  claimCounts,
  claimTotal,
  connection,
  onRetryConnection,
  onSelectDocument,
  onNewDocument,
  onDeleteDocument,
  organizer,
  onCardQuery,
  onInsertCard,
  onSelectOutline,
  onClose,
  selectedCardIds,
  context,
  relatedHits,
  associations,
  citationIndex,
  cardUsage,
  knowledge,
  cardFeedback,
  glossary,
  library,
  suggest,
  onFocusCard,
  onSearchLibrary,
  onFocusNote,
  onInsertNote,
  onOpenDocument,
  onSelectCitation,
  onEnsureCards,
}: SidebarProps) {
  const footer = connectionFooter(connection)
  const selectedSet = useMemo(() => new Set(selectedCardIds), [selectedCardIds])
  const { scrollerRef: cardScrollerRef, fadeTop: cardFadeTop, fadeBottom: cardFadeBottom } =
    useScrollFade<HTMLDivElement>()

  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <button type="button" className="mn-icon-button sidebar-close" onClick={onClose} title="关闭侧栏">
          <X size={18} />
        </button>
      </div>

      <div className="sidebar-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'docs'}
          className={tab === 'docs' ? 'is-active' : ''}
          onClick={() => onTabChange('docs')}
        >
          <FileText size={15} /> 文稿
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'cards'}
          className={tab === 'cards' ? 'is-active' : ''}
          onClick={() => onTabChange('cards')}
        >
          <WalletCards size={15} /> 卡片
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'related'}
          className={tab === 'related' ? 'is-active' : ''}
          onClick={() => onTabChange('related')}
        >
          <Link2 size={15} /> 相关
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'outline'}
          className={tab === 'outline' ? 'is-active' : ''}
          onClick={() => onTabChange('outline')}
        >
          <ListTree size={15} /> 大纲
        </button>
      </div>

      {tab === 'docs' && (
        <DocsPanel
          documents={documents}
          folders={organizer.folders}
          activeId={activeId}
          onSelectDocument={onSelectDocument}
          onNewDocument={onNewDocument}
          onDeleteDocument={onDeleteDocument}
          onCreateFolder={organizer.createFolder}
          onRenameFolder={organizer.renameFolder}
          onDeleteFolder={organizer.deleteFolder}
          onMoveDocument={organizer.moveDocument}
          onAddTag={organizer.addTag}
          onRemoveTag={organizer.removeTag}
          onReorderDocuments={organizer.reorderDocuments}
        />
      )}

      {tab === 'outline' && (
        <OutlinePanel
          outline={outline}
          coverage={coverage}
          claimCounts={claimCounts}
          claimTotal={claimTotal}
          onSelect={onSelectOutline}
        />
      )}

      {tab === 'related' && (
        <RelatedPanel
          context={context}
          hits={relatedHits}
          associations={associations}
          citationIndex={citationIndex}
          usage={cardUsage}
          knowledge={knowledge}
          documentId={activeId}
          feedback={cardFeedback}
          glossary={glossary}
          library={library}
          suggest={suggest}
          onInsert={onInsertCard}
          onFocus={onFocusCard}
          onSearchLibrary={onSearchLibrary}
          onFocusNote={onFocusNote}
          onInsertNote={onInsertNote}
          onOpenDocument={onOpenDocument}
          onSelectCitation={onSelectCitation}
        />
      )}

      {tab === 'cards' && (
        <div className="sidebar-panel cards-panel">
          <label className="search-field">
            <Search size={15} />
            <input
              value={cardQuery}
              onChange={(event) => onCardQuery(event.target.value)}
              placeholder="搜索标题、摘录与标签"
              aria-label="搜索卡片"
            />
          </label>

          <div className="card-list-wrap">
            <CardVirtualList
              className="card-list"
              scrollerRef={cardScrollerRef}
              cards={cards}
              onVisible={onEnsureCards}
              empty={
                loadingCards ? (
                  <EmptyState className="sidebar-empty">正在读取卡片…</EmptyState>
                ) : (
                  <EmptyState className="sidebar-empty">
                    {emptyMessage(connection, cardQuery)}
                  </EmptyState>
                )
              }
              renderRow={(card) => (
                <SideCardRow
                  card={card}
                  inserted={insertedCounts.get(card.id) ?? 0}
                  isCurrent={selectedSet.has(card.id)}
                  onInsert={onInsertCard}
                />
              )}
            />
            <span className={'card-fade is-top' + (cardFadeTop ? ' is-visible' : '')} />
            <span className={'card-fade is-bottom' + (cardFadeBottom ? ' is-visible' : '')} />
          </div>
        </div>
      )}

      {footer && (
        <div className={`sidebar-foot is-${footer.tone}`}>
          <span className="status-dot" />
          <span className="sidebar-foot-body">
            <span className="sidebar-foot-title" title={footer.title}>
              {footer.title}
            </span>
            <span className="sidebar-foot-hint" title={footer.hint}>
              {footer.hint}
            </span>
          </span>
          {footer.retry && (
            <button
              type="button"
              className="mn-icon-button sidebar-foot-retry"
              onClick={onRetryConnection}
              title="重新读取卡片"
              aria-label="重新读取卡片"
            >
              <RefreshCw size={14} />
            </button>
          )}
        </div>
      )}

    </aside>
  )
}
