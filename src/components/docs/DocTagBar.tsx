/**
 * 文稿标签筛选条。
 *
 * 标签按出现次数排序，多选时只留下同时带有全部选中标签的文稿。
 */

import { Tag, X } from 'lucide-react'

export interface DocTagCount {
  tag: string
  count: number
}

interface DocTagBarProps {
  /** 全部标签与各自的文稿数量。 */
  tags: DocTagCount[]
  /** 当前选中的标签。 */
  selected: string[]
  onToggle: (tag: string) => void
  onClear: () => void
}

export function DocTagBar({ tags, selected, onToggle, onClear }: DocTagBarProps) {
  if (tags.length === 0) return null
  return (
    <div className="doc-tag-bar">
      <span className="doc-tag-bar-label">
        <Tag size={12} strokeWidth={2} />
      </span>
      {tags.map((item) => {
        const active = selected.includes(item.tag)
        return (
          <button
            key={item.tag}
            type="button"
            className={`doc-tag-chip${active ? ' is-active' : ''}`}
            onClick={() => onToggle(item.tag)}
            aria-pressed={active}
            title={`${item.tag}（${item.count} 篇）`}
          >
            <span className="doc-tag-chip-name">{item.tag}</span>
            <span className="doc-tag-chip-count">{item.count}</span>
          </button>
        )
      })}
      {selected.length > 0 && (
        <button type="button" className="doc-tag-clear" onClick={onClear} title="清除筛选">
          <X size={12} strokeWidth={2.2} />
        </button>
      )}
    </div>
  )
}
