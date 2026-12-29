/**
 * 摘录的创建与读回。
 *
 * 摘录由原生层调用宿主的接口创建，宿主按模板配置的摘录工具流程走，
 * 摘出来的卡带上工具配置好的标签、颜色与 AI 归属。
 */

import type { MnCard } from '../types'
import { getAdapter } from './index'
import { loadCardDirect } from './cards'
import { mergeCardDetails } from './cardStore'
import { callNative, nativeBridgeAvailable } from './native'

export interface ExcerptResult {
  ok: boolean
  /** 脑图上的卡片标识。 */
  cardId?: string
  /** 文档笔记本里那一条的标识。 */
  noteId?: string
  /** 摘录文字。 */
  text?: string
  /** 失败原因。 */
  reason?: string
}

interface ExcerptPayload {
  ok?: boolean
  noteId?: string
  cardNoteId?: string
  excerptText?: string
  allText?: string
  startPage?: number
  reason?: string
}

/**
 * 摘录创建之后的等待时间。
 *
 * 宿主的摘录流程是异步的：调用返回时，摘录已经落到文档笔记本里，
 * 脑图上的卡片与摘录正文要过一小段时间才写完。
 * 立即读卡会读不到内容，因此留出一段等待时间。
 */
const EXCERPT_SETTLE_MS = 150
const EXCERPT_RETRY_DELAYS = [200, 400]

/**
 * 摘录创建的等待上限。
 *
 * 摘录要走宿主配置好的摘录工具流程，比其他原生调用慢。
 * 超时放宽到十秒，避免流程稍慢时被判成失败。
 */
const EXCERPT_TIMEOUT = 10_000

/** 等待指定毫秒。 */
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

/**
 * 用宿主当前的选区创建摘录。
 *
 * 选区的位置与坐标由宿主自己掌握，页面不推断。
 */
export async function createExcerptFromSelection(): Promise<ExcerptResult> {
  if (!nativeBridgeAvailable()) {
    return { ok: false, reason: '当前视图没有 MarginNote 通道' }
  }
  try {
    const payload = await callNative<ExcerptPayload>('excerpt:create', undefined, EXCERPT_TIMEOUT)
    if (!payload?.ok || !payload.noteId) {
      return { ok: false, reason: payload?.reason ?? '当前没有可摘录的选区' }
    }
    // 摘录已经创建，等宿主把卡片内容写完再读。
    await wait(EXCERPT_SETTLE_MS)
    return {
      ok: true,
      cardId: payload.cardNoteId ?? payload.noteId,
      noteId: payload.noteId,
      text: payload.excerptText ?? payload.allText ?? '',
    }
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : String(error),
    }
  }
}

function hasExcerptContent(card: MnCard): boolean {
  return Boolean(card.excerpt.trim() || card.excerptHtml?.trim() || card.media?.length)
}

/**
 * 读取摘录对应的卡片。
 *
 * 摘录刚创建时，卡片内容可能还没有写完，因此读卡要重试几次。
 * 仍然读不到时用摘录返回的文字构造最小卡片，正文里仍然有可读的引用。
 */
export async function loadExcerptCard(
  cardId: string,
  text: string,
  page?: number,
): Promise<{ card: MnCard; refreshed: boolean } | null> {
  const adapter = getAdapter()
  let incomplete: MnCard | null = null
  for (let attempt = 0; attempt <= EXCERPT_RETRY_DELAYS.length; attempt += 1) {
    try {
      // 与「刷新卡片内容」共用同一套权威读卡接口，保证标题、文献名、引用键与媒体项一致。
      const [card] = await adapter.getCards([cardId])
      if (card) {
        const normalized: MnCard =
          card.kind === 'note' ? { ...card, kind: 'excerpt' } : card
        if (hasExcerptContent(normalized)) {
          mergeCardDetails([normalized])
          return { card: normalized, refreshed: true }
        }
        incomplete = normalized
      }
    } catch {
      // 读卡失败时重试，全部失败后回落到原生直读或最小兜底。
    }
    const delay = EXCERPT_RETRY_DELAYS[attempt]
    if (delay) await wait(delay)
  }

  try {
    const fallback = await loadCardDirect(cardId, true)
    if (fallback && hasExcerptContent(fallback)) return { card: fallback, refreshed: true }
    incomplete ??= fallback
  } catch {
    // 原生直读也失败时走最小卡片兜底。
  }

  if (!text) return incomplete ? { card: incomplete, refreshed: false } : null
  return {
    refreshed: false,
    card: {
      id: cardId,
      title: text.slice(0, 40),
      excerpt: text,
      comments: [],
      tags: [],
      kind: 'excerpt',
      page,
    },
  }
}
