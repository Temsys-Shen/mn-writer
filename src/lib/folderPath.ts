import type { WriterFolder } from '../types'

/** 从根层到指定文件夹的路径。 */
export function folderPath(folders: WriterFolder[], id: string | null): WriterFolder[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]))
  const path: WriterFolder[] = []
  const seen = new Set<string>()
  let current = id ? byId.get(id) : undefined
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    path.unshift(current)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return path
}

/** 文件夹的完整路径名称。 */
export function folderPathLabel(folders: WriterFolder[], id: string): string {
  return folderPath(folders, id)
    .map((folder) => folder.name)
    .join(' / ')
}

export interface MoveDestination {
  id: string | null
  label: string
}

/** 移动对话框的目标列表：根目录在前，文件夹按完整路径排序。 */
export function moveDestinations(folders: WriterFolder[]): MoveDestination[] {
  const destinations: MoveDestination[] = [{ id: null, label: '根目录' }]
  const sorted = folders
    .map((folder) => ({ id: folder.id, label: folderPathLabel(folders, folder.id) }))
    .sort((left, right) => left.label.localeCompare(right.label, 'zh-Hans-CN'))
  return [...destinations, ...sorted]
}
