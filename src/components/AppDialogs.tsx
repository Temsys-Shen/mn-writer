/**
 * 应用的浮层集合。
 *
 * 卡片选择、交叉引用、统计、设置与相关卡片都是浮在正文之上的层，
 * 集中放在一处，主界面只负责正文与侧栏。
 */

import { CardPicker } from './CardPicker'
import { CrossRefPicker } from './CrossRefPicker'
import { FootnoteDialog } from './FootnoteDialog'
import { RelatedCardsDialog } from './RelatedCardsDialog'
import { SettingsPanel } from './SettingsPanel'
import { StatsPanel } from './StatsPanel'
import type { CrossRefTarget } from '../lib/crossRef'
import type { DocumentStats } from '../lib/documentStats'
import type { ThemeMode } from '../lib/storage'
import type { MnCard } from '../types'

interface AppDialogsProps {
  cards: MnCard[]
  insertedCounts: Map<string, number>
  loadingCards: boolean
  selectedCardIds: string[]
  onEnsureCards: (ids: string[]) => void
  onInsertCard: (card: MnCard) => void
  onFocusCard: (card: MnCard) => void
  pickerOpen: boolean
  onClosePicker: () => void
  crossRefOpen: boolean
  crossRefTargets: CrossRefTarget[]
  onCloseCrossRef: () => void
  onInsertCrossRef: (target: CrossRefTarget) => void
  statsOpen: boolean
  stats: DocumentStats
  onCloseStats: () => void
  settingsOpen: boolean
  theme: ThemeMode
  onThemeChange: (theme: ThemeMode) => void
  onCloseSettings: () => void
  relatedCard: MnCard | null
  onCloseRelated: () => void
  pendingHint: string | null
  toastHint: string | null
}

export function AppDialogs({
  cards,
  insertedCounts,
  loadingCards,
  selectedCardIds,
  onEnsureCards,
  onInsertCard,
  onFocusCard,
  pickerOpen,
  onClosePicker,
  crossRefOpen,
  crossRefTargets,
  onCloseCrossRef,
  onInsertCrossRef,
  statsOpen,
  stats,
  onCloseStats,
  settingsOpen,
  theme,
  onThemeChange,
  onCloseSettings,
  relatedCard,
  onCloseRelated,
  pendingHint,
  toastHint,
}: AppDialogsProps) {
  return (
    <>
      <CardPicker
        open={pickerOpen}
        cards={cards}
        insertedCounts={insertedCounts}
        loading={loadingCards}
        onClose={onClosePicker}
        onInsert={onInsertCard}
        selectedCardIds={selectedCardIds}
        onEnsureCards={onEnsureCards}
      />

      <CrossRefPicker
        open={crossRefOpen}
        targets={crossRefTargets}
        onClose={onCloseCrossRef}
        onInsert={onInsertCrossRef}
      />

      <StatsPanel open={statsOpen} stats={stats} onClose={onCloseStats} />

      <SettingsPanel
        open={settingsOpen}
        theme={theme}
        onThemeChange={onThemeChange}
        onClose={onCloseSettings}
      />

      <RelatedCardsDialog
        card={relatedCard}
        cards={cards}
        key={relatedCard?.id ?? 'related-cards'}
        onClose={onCloseRelated}
        onInsert={onInsertCard}
        onFocus={onFocusCard}
      />

      <FootnoteDialog />

      {pendingHint && <div className="toast is-pending">{pendingHint}</div>}
      {toastHint && <div className="toast">{toastHint}</div>}
    </>
  )
}

