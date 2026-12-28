/**
 * 文稿导出。
 *
 * 网页视图不处理下载请求，锚点点击会被静默丢弃。
 * 导出交给原生层写盘，再由系统的保存与分享面板接手。
 */

import { callNative, nativeBridgeAvailable } from './native'

export interface ExportResult {
  /** 文件是否已经写好。 */
  ok: boolean
  /** 文件所在的完整路径。 */
  path?: string
  /** 系统保存面板是否弹出。 */
  shared?: boolean
  /** 失败原因。 */
  reason?: string
}

const EXPORT_TIMEOUT = 15_000

/** Markdown 的统一类型标识。 */
export const MARKDOWN_UTI = 'public.plain-text'
/** JSON 的统一类型标识。 */
export const JSON_UTI = 'public.json'

/** 把内容交给原生层写成文件并弹出保存面板。没有原生桥时返回失败。 */
export async function saveExportFile(
  filename: string,
  content: string,
  uti: string,
): Promise<ExportResult> {
  if (!nativeBridgeAvailable()) return { ok: false, reason: 'no-bridge' }
  try {
    const result = await callNative<ExportResult>(
      'export:save',
      { filename, content, uti },
      EXPORT_TIMEOUT,
    )
    return {
      ok: result?.ok === true,
      path: result?.path,
      shared: result?.shared,
      reason: result?.reason,
    }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}
