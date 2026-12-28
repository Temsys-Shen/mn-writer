/**
 * 卡片的窗口化列表。
 *
 * 只渲染视口内的行，行高由内容决定。
 * 行进入视口时把卡片标识交出去，调用方据此按需补齐详情。
 *
 * 窗口化必须给出容器高度与每一行的位移，
 * 这两处几何量只能写在行内，其余外观由 CSS 类管理。
 */

import { useVirtualizer } from '@tanstack/react-virtual'
import { useEffect, useRef, type ReactNode } from 'react'
import type { MnCard } from '../types'

interface CardVirtualListProps {
  /** 列表里的卡片。 */
  cards: MnCard[]
  /** 渲染一行。 */
  renderRow: (card: MnCard, index: number) => ReactNode
  /** 滚动容器的引用，由调用方持有时用于渐变等外围效果。 */
  scrollerRef?: React.RefObject<HTMLDivElement | null>
  /** 滚动容器的类名。 */
  className?: string
  /** 行的类名。 */
  rowClassName?: string
  /** 一行的估计高度，行高确定以后按实测值排布。 */
  estimateSize?: number
  /** 视口外多渲染的行数。 */
  overscan?: number
  /** 需要滚到视野里的行号。 */
  activeIndex?: number | null
  /** 可见行变化时给出卡片标识。 */
  onVisible?: (ids: string[]) => void
  /** 一次最多给出多少个标识。超出部分等下一轮再给。 */
  visibleLimit?: number
  /** 没有卡片时显示的内容。 */
  empty?: ReactNode
}

export function CardVirtualList({
  cards,
  renderRow,
  scrollerRef,
  className,
  rowClassName,
  estimateSize = 96,
  overscan = 8,
  activeIndex = null,
  onVisible,
  visibleLimit = 40,
  empty,
}: CardVirtualListProps) {
  const ownRef = useRef<HTMLDivElement | null>(null)
  const ref = scrollerRef ?? ownRef
  const lastSignature = useRef('')
  // 虚拟器返回的函数不能被记忆化，React 编译器因此跳过这个组件的优化。
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: cards.length,
    getScrollElement: () => ref.current,
    estimateSize: () => estimateSize,
    overscan,
    getItemKey: (index) => cards[index]?.id ?? index,
  })
  const items = virtualizer.getVirtualItems()
  const signature = items.map((item) => item.key).join(',')

  useEffect(() => {
    if (!onVisible || signature === lastSignature.current) return
    lastSignature.current = signature
    const ids: string[] = []
    for (const item of items.slice(0, visibleLimit)) {
      const card = cards[item.index]
      if (card) ids.push(card.id)
    }
    onVisible(ids)
  }, [cards, items, onVisible, signature, visibleLimit])

  useEffect(() => {
    if (activeIndex === null || activeIndex < 0) return
    virtualizer.scrollToIndex(activeIndex, { align: 'auto' })
  }, [activeIndex, virtualizer])

  if (cards.length === 0) {
    return (
      <div className={className} ref={ref}>
        {empty}
      </div>
    )
  }

  return (
    <div className={className} ref={ref}>
      <div
        className="card-virtual-inner"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {items.map((item) => {
          const card = cards[item.index]
          if (!card) return null
          return (
            <div
              key={item.key}
              className={rowClassName ? `card-virtual-row ${rowClassName}` : 'card-virtual-row'}
              data-index={item.index}
              ref={virtualizer.measureElement}
              style={{ transform: `translateY(${item.start}px)` }}
            >
              {renderRow(card, item.index)}
            </div>
          )
        })}
      </div>
    </div>
  )
}
