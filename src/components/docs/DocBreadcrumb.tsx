/**
 * 文稿面板的面包屑与新建入口。
 *
 * 文件夹按层展示，面包屑给出回到任意上层的路径。
 * 面包屑同时是投放目标，把文稿拖上去即可归到那一层。
 */

import { ChevronRight, FilePlus2, FolderPlus } from 'lucide-react'
import type { WriterFolder } from '../../types'

interface DocBreadcrumbProps {
  /** 从根层到当前文件夹的路径。 */
  path: WriterFolder[]
  /** 拖拽经过面包屑时高亮。 */
  dropFolderId: string | null
  onNavigate: (folderId: string | null) => void
  onCreateFolder: () => void
  onCreateDocument: () => void
}

export function DocBreadcrumb({
  path,
  dropFolderId,
  onNavigate,
  onCreateFolder,
  onCreateDocument,
}: DocBreadcrumbProps) {
  return (
    <div className="doc-toolbar">
      <nav className="doc-breadcrumb" aria-label="文稿位置">
        <button
          type="button"
          className={`doc-breadcrumb-item${path.length === 0 ? ' is-current' : ''}${
            dropFolderId === '' ? ' is-drop-target' : ''
          }`}
          onClick={() => onNavigate(null)}
          title="回到全部文稿"
          data-drop-kind="breadcrumb"
          data-drop-id=""
        >
          文稿
        </button>
        {path.map((folder, index) => (
          <span className="doc-breadcrumb-step" key={folder.id}>
            <ChevronRight size={12} strokeWidth={2} />
            <button
              type="button"
              className={`doc-breadcrumb-item${index === path.length - 1 ? ' is-current' : ''}${
                dropFolderId === folder.id ? ' is-drop-target' : ''
              }`}
              onClick={() => onNavigate(folder.id)}
              title={folder.name}
              data-drop-kind="breadcrumb"
              data-drop-id={folder.id}
            >
              {folder.name}
            </button>
          </span>
        ))}
      </nav>
      <div className="doc-toolbar-actions">
        <button
          type="button"
          className="mn-icon-button doc-toolbar-button"
          onClick={onCreateFolder}
          title="新建文件夹"
          aria-label="新建文件夹"
        >
          <FolderPlus size={15} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          className="mn-icon-button doc-toolbar-button"
          onClick={onCreateDocument}
          title="在此处新建文稿"
          aria-label="在此处新建文稿"
        >
          <FilePlus2 size={15} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  )
}
