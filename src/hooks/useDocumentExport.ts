import type { Editor, JSONContent } from '@tiptap/core'
import { useCallback } from 'react'
import { documentTitleFromFile, parseDocumentFile } from '../lib/documentFile'
import { docToMarkdown } from '../lib/markdown'
import { JSON_UTI, MARKDOWN_UTI, saveExportFile } from '../mn/exports'
import { nativeBridgeAvailable } from '../mn/native'

/** 把内容写入文件并触发下载。浏览器演示模式没有原生层时用它。 */
function downloadFile(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** 把标题转成安全的文件名。 */
export function safeFilename(title: string): string {
  return title.replace(/[\\/:*?"<>|]/g, '-').trim() || '未命名文稿'
}

interface ExportOptions {
  editor: Editor | null
  title: string
  onToast: (message: string) => void
  importDocument: (title: string, content: JSONContent) => { title: string }
}

/**
 * 文稿的导出与恢复。
 *
 * Markdown 用于继续排版，JSON 备份保留完整结构与卡片快照。
 * 有原生桥时文件由原生层写盘并交给系统保存面板，
 * 没有原生桥时退回浏览器的下载。
 */
export function useDocumentExport({
  editor,
  title,
  onToast,
  importDocument,
}: ExportOptions) {
  const copyMarkdown = useCallback(async () => {
    if (!editor) return
    const markdown = docToMarkdown(editor.getJSON())
    try {
      await navigator.clipboard.writeText(markdown)
      onToast('Markdown 已复制')
    } catch {
      onToast('复制失败，请检查剪贴板权限')
    }
  }, [editor, onToast])

  const exportFile = useCallback(
    async (filename: string, content: string, uti: string, type: string) => {
      if (!nativeBridgeAvailable()) {
        downloadFile(filename, content, type)
        onToast(`${filename} 已下载`)
        return
      }
      const result = await saveExportFile(filename, content, uti)
      if (!result.ok) {
        onToast('导出失败，请稍后重试')
        return
      }
      onToast(result.shared ? `已导出 ${filename}` : `已保存到 ${result.path ?? filename}`)
    },
    [onToast],
  )

  const downloadMarkdown = useCallback(() => {
    if (!editor) return
    void exportFile(
      `${safeFilename(title)}.md`,
      docToMarkdown(editor.getJSON()),
      MARKDOWN_UTI,
      'text/markdown',
    )
  }, [editor, exportFile, title])

  const downloadJson = useCallback(() => {
    if (!editor) return
    void exportFile(
      `${safeFilename(title)}.json`,
      JSON.stringify(editor.getJSON(), null, 2),
      JSON_UTI,
      'application/json',
    )
  }, [editor, exportFile, title])

  const importJson = useCallback(
    async (file: File) => {
      if (!editor) return
      try {
        const content = parseDocumentFile(await file.text())
        editor.schema.nodeFromJSON(content)
        const imported = importDocument(documentTitleFromFile(file.name), content)
        onToast(`已恢复「${imported.title}」`)
      } catch (error) {
        onToast(error instanceof Error ? error.message : '导入失败，请检查文件内容')
      }
    },
    [editor, importDocument, onToast],
  )

  return { copyMarkdown, downloadMarkdown, downloadJson, importJson }
}
