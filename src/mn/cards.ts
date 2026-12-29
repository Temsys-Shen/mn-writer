/**
 * 卡片读取。
 *
 * 学习集先读脑图骨架，详情按需或按批补齐；
 * 正文里的卡片走批量接口，摘录刚创建时走原生直读。
 */

import type { MnCard } from '../types'
import { callBridge, readCapabilities } from './client'
import { toCard, type BatchResult, type MindNode, type NoteItem } from './cardShape'
import { callNative, nativeBridgeAvailable } from './native'
import { loadCitekeyIndex } from './zoteroIndex'

interface TreePage {
  nodes?: MindNode[]
  nextCursor?: string | null
  walkLimitReached?: boolean
  nodeTotal?: number
}

interface DocumentItem {
  bookmd5?: string
  title?: string
}

interface DocumentList {
  items?: DocumentItem[]
}

const TREE_PAGE_LIMIT = 500
const TREE_MAX_PAGES = 40
const NOTE_BATCH_LIMIT = 200
/** 一次原生直读里最多读多少张卡。读得越多，单次调用越省。 */
const NATIVE_BATCH_LIMIT = 40
/** 视口读取时每批的卡片数。批量太大会在原生侧形成一次长阻塞。 */
const VISIBLE_BATCH_LIMIT = 8

function chunk<T>(items: T[], size: number): T[][] {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size))
  }
  return result
}

/** 读整棵脑图。翻页直到取完或撞上硬顶。 */
export async function loadTree(topicId: string): Promise<{ nodes: MindNode[]; truncated: boolean }> {
  const nodes: MindNode[] = []
  const seen = new Set<string>()
  let cursor: string | null = null
  let truncated = false

  for (let page = 0; page < TREE_MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ sort: 'document', limit: String(TREE_PAGE_LIMIT) })
    if (cursor) params.set('cursor', cursor)
    const result = await callBridge<TreePage>(
      `/study-sets/${encodeURIComponent(topicId)}/tree?${params.toString()}`,
    )
    for (const node of result.nodes ?? []) {
      if (!node.noteid || seen.has(node.noteid)) continue
      seen.add(node.noteid)
      nodes.push(node)
    }
    if (result.walkLimitReached) truncated = true
    cursor = result.nextCursor ?? null
    if (!cursor) break
    if (page === TREE_MAX_PAGES - 1) truncated = true
  }

  return { nodes, truncated }
}

const CITEKEY_CACHE_TTL = 30_000
const DOCUMENTS_CACHE_TTL = 60_000

let citekeysCache: { value: Record<string, string>; readAt: number } | null = null
let citekeysInflight: Promise<Record<string, string>> | null = null

const documentsCache = new Map<string, { items: DocumentItem[]; readAt: number }>()
const documentsInflight = new Map<string, Promise<DocumentItem[]>>()

export async function loadCitationKeys(): Promise<Record<string, string>> {
  if (!nativeBridgeAvailable()) return {}
  if (citekeysCache && Date.now() - citekeysCache.readAt < CITEKEY_CACHE_TTL) {
    return citekeysCache.value
  }
  if (citekeysInflight) return citekeysInflight

  citekeysInflight = (async () => {
    const values: Record<string, string> = {}
    try {
      const result = await callNative<{ values?: Record<string, string> }>('citekey:list')
      Object.assign(values, result?.values ?? {})
    } catch {
      // 读不到共享缓存时只用 Zotero 索引。
    }
    const index = await loadCitekeyIndex()
    const merged = { ...values, ...index }
    citekeysCache = { value: merged, readAt: Date.now() }
    return merged
  })().finally(() => {
    citekeysInflight = null
  })

  return citekeysInflight
}

async function loadDocuments(topicId: string): Promise<DocumentItem[]> {
  const cached = documentsCache.get(topicId)
  if (cached && Date.now() - cached.readAt < DOCUMENTS_CACHE_TTL) {
    return cached.items
  }
  const inflight = documentsInflight.get(topicId)
  if (inflight) return inflight

  const task = (async () => {
    try {
      const result = await callBridge<DocumentList>(
        `/study-sets/${encodeURIComponent(topicId)}/documents`,
      )
      const items = result.items ?? []
      documentsCache.set(topicId, { items, readAt: Date.now() })
      return items
    } catch {
      return cached?.items ?? []
    }
  })().finally(() => {
    documentsInflight.delete(topicId)
  })

  documentsInflight.set(topicId, task)
  return task
}

async function batchGet(noteIds: string[], batchSize: number): Promise<NoteItem[]> {
  const batches = chunk(noteIds, Math.min(Math.max(batchSize, 1), NOTE_BATCH_LIMIT))
  const results = await Promise.all(
    batches.map((group) =>
      callBridge<BatchResult>('/notes/batch-get', {
        method: 'POST',
        body: { noteIds: group, addons: ['*'], comments: true },
      }),
    ),
  )
  return results.flatMap((result) => result.items ?? [])
}

export interface DetailOptions {
  /** 每批读取的卡片数量。 */
  batchSize?: number
  /** 详情已经就绪的卡片不再读取。 */
  skip?: (noteId: string) => boolean
  /** 每读到一批就回调一次，界面据此分批提交。 */
  onBatch?: (cards: MnCard[]) => void
}

/**
 * 用原生直读补齐已经拿到节点身份的卡片详情。
 *
 * 批次之间让出主线程，界面可以在读取期间继续响应输入。
 */
export async function loadNativeCardDetails(
  nodes: MindNode[],
  options: DetailOptions = {},
): Promise<MnCard[]> {
  if (!nativeBridgeAvailable() || nodes.length === 0) return []
  const batchSize = options.batchSize ?? NATIVE_BATCH_LIMIT
  const nodeById = new Map(nodes.map((node) => [node.noteid, node]))
  const ids = nodes.map((node) => node.noteid).filter(Boolean)
  const cards: MnCard[] = []
  for (const group of chunk(ids, batchSize)) {
    const wanted = options.skip ? group.filter((id) => !options.skip?.(id)) : group
    if (wanted.length === 0) continue
    // 每批之间让出主线程，界面在读取期间仍然能响应输入与滚动。
    if (cards.length > 0) await new Promise((resolve) => setTimeout(resolve, 0))
    try {
      const batch: MnCard[] = []
      const payload = await callNative<{ items?: NoteItem[] }>(
        'cards:read',
        { noteIds: wanted },
        15_000,
      )
      for (const item of payload?.items ?? []) {
        if (!item.found || !item.noteid) continue
        const card = toCard(item, nodeById.get(item.noteid), undefined, {}, undefined)
        batch.push(card)
        cards.push(card)
      }
      if (batch.length > 0) options.onBatch?.(batch)
    } catch {
      // 某批原生直读失败时继续后续批次。
    }
  }
  return cards
}

/**
 * 按标识直读一批卡片的详情。
 *
 * 视口里的卡片一次读完，宿主调用次数因此与滚动次数成正比，
 * 而不是与卡片总数成正比。
 */
export async function loadNativeCardBatch(noteIds: string[]): Promise<MnCard[]> {
  if (!nativeBridgeAvailable() || noteIds.length === 0) return []
  const unique = [...new Set(noteIds.filter(Boolean))].slice(0, VISIBLE_BATCH_LIMIT)
  try {
    const payload = await callNative<{ items?: NoteItem[] }>(
      'cards:read',
      { noteIds: unique },
      15_000,
    )
    const cards: MnCard[] = []
    for (const item of payload?.items ?? []) {
      if (!item.found || !item.noteid) continue
      cards.push(toCard(item, undefined, undefined, {}, item.sourceAnchor?.bookmd5 ?? undefined))
    }
    return cards
  } catch {
    return []
  }
}

/** 按标识批量读卡，用于正文里的卡片刷新。 */
export async function loadCards(noteIds: string[], topicId?: string): Promise<MnCard[]> {
  const unique = [...new Set(noteIds.filter(Boolean))]
  if (unique.length === 0) return []

  const capabilities = await readCapabilities()
  const batchSize = capabilities.noteMetadata?.maxNoteIds ?? NOTE_BATCH_LIMIT
  const [items, documents, citekeys] = await Promise.all([
    batchGet(unique, batchSize),
    topicId ? loadDocuments(topicId) : Promise.resolve<DocumentItem[]>([]),
    loadCitationKeys(),
  ])

  const docTitles = new Map(
    documents
      .filter((item): item is DocumentItem & { bookmd5: string } => Boolean(item.bookmd5))
      .map((item) => [item.bookmd5, item.title ?? '']),
  )

  const cards: MnCard[] = []
  for (const item of items) {
    if (!item.found || !item.noteid) continue
    const bookmd5 = item.sourceAnchor?.bookmd5
    cards.push(
      toCard(item, undefined, bookmd5 ? docTitles.get(bookmd5) : undefined, citekeys, bookmd5),
    )
  }
  return cards
}

/**
 * 直读单张卡片。
 *
 * 嵌入脑图区的视图访问不到网页桥，读卡走代理会等满超时。
 * 原生层能直连 MarginNote 的数据库接口，因此先用原生直读，
 * 直读不到再回落到网页桥。
 */
export async function loadCardDirect(noteId: string, isExcerpt = false): Promise<MnCard | null> {
  if (!noteId) return null
  if (nativeBridgeAvailable()) {
    try {
      const payload = await callNative<{ items?: NoteItem[] }>('cards:read', {
        noteIds: [noteId],
        isExcerpt,
      })
      const item = payload?.items?.[0]
      if (item?.found && item.noteid) {
        return toCard(
          item,
          undefined,
          undefined,
          {},
          item.sourceAnchor?.bookmd5 ?? undefined,
        )
      }
    } catch {
      // 直读失败时回落到网页桥。
    }
  }
  try {
    const cards = await loadCards([noteId])
    return cards[0] ?? null
  } catch {
    return null
  }
}
