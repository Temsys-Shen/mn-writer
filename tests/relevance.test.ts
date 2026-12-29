import assert from 'node:assert/strict'
import type { MnCard } from '../src/types'
import { findAssociations } from '../src/lib/associations'
import { buildRelationIndex, findCardRelations, gramJaccard } from '../src/lib/relations'
import { buildRelevanceIndex, searchRelevantCards } from '../src/lib/relevance'
import {
  candidateIdsForTerms,
  conceptWordsOf,
  getRelevanceSnapshot,
  subscribeRelevance,
  syncRelevanceCards,
} from '../src/lib/relevanceStore'
import { termCounts } from '../src/lib/tokenize'

function card(id: string, fields: Partial<MnCard> = {}): MnCard {
  return {
    id,
    title: '',
    excerpt: '',
    comments: [],
    tags: [],
    kind: 'note',
    ...fields,
  }
}

function waitForFlush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 240))
}

// 中文二元组与英文、数字锚点。
assert.deepEqual([...termCounts('认知负荷 CMRC2018 87.4%').keys()], [
  '认知',
  '知负',
  '负荷',
  'cmrc2018',
  '87.4',
])

// BM25F 按字段权重、逆文档频率与长度归一化排序。
const cards = [
  card('title-hit', {
    title: '认知负荷理论',
    excerpt: '教学设计中需要降低外在负荷。',
    tags: ['教育'],
  }),
  card('comment-hit', {
    title: '课堂笔记',
    excerpt: '记录课堂观察。',
    comments: [{ text: '作者提到认知负荷理论', format: 'text' }],
  }),
  card('anchor', {
    title: '实验结果',
    excerpt: 'CMRC2018 的召回率达到 87.4%。',
  }),
  card('noise', {
    title: '无关材料',
    excerpt: '天气与交通状况的观测记录。',
  }),
]
const index = buildRelevanceIndex(cards)
const query = { text: '认知负荷理论' }
const hits = searchRelevantCards(index, query, { limit: 4 })
assert.equal(hits[0]?.card.id, 'title-hit')
assert.ok(hits.some((hit) => hit.card.id === 'comment-hit'))
assert.ok(hits[0] && hits[0].coverage > 0 && hits[0].coverage < 1)
assert.ok(hits[0] && hits[0].fields.includes('title'))
assert.ok(hits[0] && hits[0].terms.length > 0)
assert.ok(hits[0] && hits[0].passage.length > 0)

// 精确数字与英文锚点不拆成字符子词。
const anchorHits = searchRelevantCards(index, {
  text: 'CMRC2018 召回率 87.4%',
})
assert.equal(anchorHits[0]?.card.id, 'anchor')
assert.ok(anchorHits[0]?.terms.includes('87.4'))
assert.ok(anchorHits[0]?.terms.includes('cmrc2018'))

// 排除、引用注入与反馈分档。
const filtered = searchRelevantCards(index, query, {
  excludeIds: new Set(['title-hit']),
  citedIds: new Set(['anchor']),
  feedback: new Map([['comment-hit', -1]]),
  limit: 4,
})
assert.equal(filtered[0]?.card.id, 'anchor')
assert.equal(filtered[0]?.cited, true)
assert.ok(!filtered.some((hit) => hit.card.id === 'title-hit'))
assert.equal(filtered[filtered.length - 1]?.card.id, 'comment-hit')

// 反向表限定候选，结果等价。
const candidates = new Set(['title-hit', 'comment-hit'])
const pruned = searchRelevantCards(index, query, { candidateIds: candidates, limit: 4 })
assert.deepEqual(
  pruned.map((hit) => hit.card.id),
  hits.filter((hit) => candidates.has(hit.card.id)).map((hit) => hit.card.id),
)

// 字符 n-gram Jaccard 与卡片关联。
const a = card('a', {
  title: '认知负荷',
  excerpt: '教学设计中的外在负荷',
  tags: ['主题/认知'],
  citationKey: 'wang2024',
  documentTitle: '教学研究',
})
const b = card('b', {
  title: '认知负荷',
  excerpt: ' Reduces extraneous load in teaching design ',
  tags: ['主题/认知'],
  citationKey: 'wang2024',
  documentTitle: '教学研究',
})
const c = card('c', {
  title: '天气记录',
  excerpt: '降雨量与温度变化',
})
const grams = (text: string): Set<string> => new Set(termCounts(text).keys())
assert.ok(gramJaccard(grams('认知负荷'), grams('认知负荷与教学')) > 0)
assert.equal(gramJaccard(new Set(), grams('认知')), 0)
const relations = findCardRelations(a, [a, b, c])
assert.equal(relations[0]?.kind, 'citation')
assert.equal(relations[0]?.card.id, 'b')

const relationIndex = buildRelationIndex([a, b, c])
const associations = findAssociations(relationIndex, [
  { card: a, score: 1, coverage: 1, fields: ['title'], terms: [], passage: '', cited: false },
])
assert.equal(associations[0]?.card.id, 'b')

// 增量索引：新增、复用、更新与删除。
syncRelevanceCards('topic-1', cards)
await waitForFlush()
let state = getRelevanceSnapshot()
assert.equal(state.index.profiles.size, cards.length)
assert.ok(state.postings.size > 0)
assert.ok(candidateIdsForTerms(state, ['认知']).has('title-hit'))
assert.ok(conceptWordsOf(a).size > 0)

const notified: number[] = []
const unsubscribe = subscribeRelevance(() => notified.push(getRelevanceSnapshot().version))
syncRelevanceCards('topic-1', [...cards, card('added', { title: '认知负荷扩展' })])
await waitForFlush()
state = getRelevanceSnapshot()
assert.equal(state.index.profiles.size, cards.length + 1)
assert.ok(notified.length > 0)

// 内容变化后画像重建。
const changed = cards.map((item) =>
  item.id === 'noise' ? { ...item, title: '认知负荷的新材料' } : item,
)
syncRelevanceCards('topic-1', changed)
await waitForFlush()
state = getRelevanceSnapshot()
assert.equal(state.index.profiles.get('noise')?.card.title, '认知负荷的新材料')
assert.ok(candidateIdsForTerms(state, ['认知']).has('noise'))

// 删除卡片与切换学习集。
syncRelevanceCards('topic-1', cards)
await waitForFlush()
state = getRelevanceSnapshot()
assert.equal(state.index.profiles.size, cards.length)
assert.ok(!candidateIdsForTerms(state, ['认知']).has('noise'))
syncRelevanceCards('topic-2', [a, b])
await waitForFlush()
state = getRelevanceSnapshot()
assert.equal(state.topicId, 'topic-2')
assert.equal(state.index.profiles.size, 2)
unsubscribe()
