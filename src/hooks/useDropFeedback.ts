/**
 * 拖入正文时的记录与提示。
 *
 * 侧栏卡片与文档摘录两条路径的记录方式一致，合并在一处处理。
 */

import { useCallback } from 'react'
import { cardLabel } from '../lib/cardSummary'
import type { MnCard } from '../types'

interface DropFeedbackOptions {
  /** 记录卡片的使用痕迹。 */
  onRecordUse: (cardId: string) => void
  /** 显示提示。 */
  onToast: (message: string) => void
}

export function useDropFeedback({ onRecordUse, onToast }: DropFeedbackOptions) {
  /** 侧栏卡片被拖入正文。 */
  const onDropCard = useCallback(
    (card: MnCard, count: number) => {
      onRecordUse(card.id)
      const label = cardLabel(card)
      onToast(
        count > 1 ? `已插入「${label}」，正文共有 ${count} 处引用` : `已插入「${label}」`,
      )
    },
    [onRecordUse, onToast],
  )

  /** 文档选区被拖入正文，摘录已经由宿主创建。 */
  const onDropExcerpt = useCallback(
    (card: MnCard) => {
      onRecordUse(card.id)
      onToast(`已摘录「${cardLabel(card)}」`)
    },
    [onRecordUse, onToast],
  )

  return { onDropCard, onDropExcerpt }
}