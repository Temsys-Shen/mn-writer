/**
 * 侧栏里的一张卡片。
 *
 * 行的外观只取决于卡片、引用次数与是否当前卡片，
 * 记忆化之后，列表滚动与筛选时只有变化的行重新渲染。
 */

import { Check } from 'lucide-react'
import { memo } from 'react'
import { setDraggedCard, takeDraggedCard } from '../editor/dragCard'
import { cardSummary } from '../lib/cardSummary'
import type { MnCard } from '../types'
import { CardHeading } from './CardHeading'
import { CardSkeleton } from './CardSkeleton'

interface SideCardRowProps {
  card: MnCard
  /** 正文里已经引用这张卡片的次数。 */
  inserted: number
  /** 是否是 MarginNote 里当前选中的卡片。 */
  isCurrent: boolean
  onInsert: (card: MnCard) => void
}

export const SideCardRow = memo(function SideCardRow({
  card,
  inserted,
  isCurrent,
  onInsert,
}: SideCardRowProps) {
  // 详情还在读取时显示骨架，列表不会因为内容到达而跳动。
  if (card.pending) return <CardSkeleton />
  const summary = cardSummary(card)
  const tags = card.tags.slice(0, 2)
  return (
    <button
      type="button"
      className="side-card"
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData('application/x-mn-card', card.id)
        event.dataTransfer.setData('text/plain', card.id)
        event.dataTransfer.effectAllowed = 'copy'
        setDraggedCard(card)
      }}
      onDragEnd={() => takeDraggedCard()}
      onClick={() => onInsert(card)}
      title={
        inserted > 0
          ? `正文已有 ${inserted} 处引用，点击再插入一份`
          : '点击插入到光标位置，或拖入正文'
      }
    >
      <span className="side-card-accent" data-kind={card.kind} />
      <span className="side-card-body">
        <CardHeading summary={summary} className="side-card-title" />
        {summary.body && <span className="side-card-excerpt">{summary.body}</span>}
        {summary.detail && <span className="side-card-meta">{summary.detail}</span>}
        {(isCurrent || inserted > 0 || tags.length > 0) && (
          <span className="side-card-tags">
            {isCurrent && <span className="mn-tag is-current">当前</span>}
            {inserted > 0 && (
              <span className="mn-tag is-inserted">
                <Check size={10} strokeWidth={2.4} />
                {inserted > 1 ? `已插入 ${inserted}` : '已插入'}
              </span>
            )}
            {tags.map((tag) => (
              <span className="mn-tag" key={tag}>
                {tag}
              </span>
            ))}
          </span>
        )}
      </span>
    </button>
  )
})
