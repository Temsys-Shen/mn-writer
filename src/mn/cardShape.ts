/**
 * 卡片的形状。
 *
 * 宿主与原生直读给出的条目结构各不相同，
 * 这里把它们整理成页面统一使用的卡片。
 */

import type { CardKind, MnCard } from '../types'
import { collectMedia, type MediaPart } from './cardMedia'
import { cardTexts, readComments, readExcerpt, readRichHtml } from './cardText'
import { readZoteroMeta } from './zoteroMeta'

/** 脑图节点。 */
export interface MindNode {
  noteid: string
  title?: string
  preview?: string
  depth?: number
  docPage?: number
  docBookmd5?: string
}

export interface TextItem {
  index: number
  text?: string
  excerpt?: boolean
  kind?: string
}

/** 宿主与原生直读共用的卡片条目。 */
export interface NoteItem {
  noteid?: string
  found?: boolean
  title?: string
  preview?: string
  texts?: TextItem[]
  parts?: MediaPart[]
  comments?: Array<{ text?: string; type?: string }>
  hashtags?: string[]
  metadata?: { colorIndex?: number }
  sourceAnchor?: { page?: number | null; bookmd5?: string; hasExcerpt?: boolean }
  addonValues?: Record<string, unknown>
  hasInk?: boolean
}

export interface BatchResult {
  items?: NoteItem[]
}

function readCitationKey(
  card: NoteItem,
  citekeys: Record<string, string> = {},
  docMd5?: string,
): string | undefined {
  for (const value of Object.values(card.addonValues ?? {})) {
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value) as { citationKey?: string }
        if (parsed?.citationKey) return parsed.citationKey
      } catch {
        // 非 JSON 的插件字段按普通文本跳过。
      }
    }
    if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>
      if (typeof record.citationKey === 'string') return record.citationKey
      if (typeof record.zoteroKey === 'string') return record.zoteroKey
    }
  }
  const meta = readZoteroMeta(cardTexts(card))
  if (meta?.citationKey) return meta.citationKey
  if (meta?.itemKey && citekeys[meta.itemKey]) return citekeys[meta.itemKey]
  if (meta?.docMd5 && citekeys[meta.docMd5]) return citekeys[meta.docMd5]
  if (docMd5 && citekeys[docMd5]) return citekeys[docMd5]
  const tag = card.hashtags?.find((item) => item.startsWith('cite:'))
  return tag?.slice('cite:'.length)
}

function readKind(card: NoteItem): CardKind {
  if (card.hashtags?.some((tag) => tag === '文献' || tag.startsWith('kind/literature'))) {
    return 'literature'
  }
  if (card.sourceAnchor?.hasExcerpt || card.texts?.some((item) => item.excerpt)) {
    return 'excerpt'
  }
  return 'note'
}

/**
 * 卡片标题。
 *
 * `items[].title` 是完整的显示标题，卡片没有标题时为空串。
 * `preview` 是正文首段的兜底，不能充当标题，
 * 因此只有接口没有返回标题字段时才退回脑图节点。
 */
function readTitle(card: NoteItem, node: MindNode | undefined): string {
  if (typeof card.title === 'string') return card.title.trim()
  return (node?.title ?? '').trim()
}

/** 宿主的显示预览：有标题时是标题，没有标题时取正文首段。 */
function readPreview(card: NoteItem, node: MindNode | undefined): string {
  if (typeof card.preview === 'string') return card.preview.trim()
  return (node?.preview ?? '').trim()
}

/** 把条目整理成页面使用的卡片。 */
export function toCard(
  card: NoteItem,
  node: MindNode | undefined,
  docTitle: string | undefined,
  citekeys: Record<string, string> = {},
  docMd5?: string,
): MnCard {
  const page = card.sourceAnchor?.page ?? node?.docPage
  const excerpt = readExcerpt(card)
  const richHtml = readRichHtml(card)
  const media = collectMedia(card.parts, [...cardTexts(card), excerpt, richHtml ?? ''])
  return {
    id: card.noteid ?? node?.noteid ?? '',
    title: readTitle(card, node),
    preview: readPreview(card, node),
    excerpt,
    excerptHtml: richHtml,
    media: media.items,
    comments: readComments(card, excerpt),
    tags: card.hashtags ?? [],
    page: typeof page === 'number' ? page : undefined,
    documentTitle: docTitle,
    citationKey: readCitationKey(card, citekeys, docMd5),
    colorIndex: card.metadata?.colorIndex,
    kind: readKind(card),
  }
}

/** 用脑图节点拼出骨架卡片，详情到达之前先顶上。 */
export function skeletonCard(node: MindNode): MnCard {
  return {
    id: node.noteid,
    pending: true,
    title: node.title ?? '',
    preview: node.preview,
    excerpt: node.preview ?? '',
    comments: [],
    tags: [],
    page: node.docPage,
    kind: 'note',
  }
}

/**
 * 骨架卡片与详情卡片的区别。
 *
 * 骨架只有标题与预览，详情才有摘录、批注与标签。
 * 界面据此判断一行要不要再去读一次。
 */
export function isSkeletonCard(card: MnCard): boolean {
  return card.comments.length === 0 && card.tags.length === 0 && card.excerpt === card.preview
}
