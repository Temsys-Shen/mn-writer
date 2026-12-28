/**
 * 卡片骨架屏。
 *
 * 卡片详情还在读取时，列表里先显示占位骨架。
 * 骨架的形状与真实卡片一致，列表因此不会因为内容到达而跳动。
 */

interface CardSkeletonProps {
  /** 骨架行数。一张卡片有标题、正文与标签三部分。 */
  rows?: number
}

export function CardSkeleton({ rows = 3 }: CardSkeletonProps) {
  return (
    <div className="side-card is-skeleton" aria-hidden="true">
      <span className="side-card-accent" />
      <span className="side-card-body">
        <span className="side-card-title is-skeleton-line is-skeleton-title" />
        {Array.from({ length: rows }, (_, index) => (
          <span
            key={index}
            className="side-card-excerpt is-skeleton-line"
            style={{ width: `${100 - index * 18}%` }}
          />
        ))}
        <span className="side-card-tags">
          <span className="is-skeleton-block" />
          <span className="is-skeleton-block" />
        </span>
      </span>
    </div>
  )
}
