/**
 * 宿主垫子的检测。
 *
 * 嵌入脑图区的视图里没有 window.mn。
 * 即使宿主给自建视图也注入了一个，那份对象不受理网页桥请求，
 * 用它判断会得到一个能启动却读不到数据的界面。
 * 因此只有在浮动窗口里才认 window.mn。
 */

/** 宿主垫子的接口。与原生层注入的对象对应。 */
export interface MnWriterHost {
  call<T>(name: string, payload?: unknown): Promise<T>
  on?(event: string, handler: (data: unknown) => void): void
}

declare global {
  interface Window {
    mnwriter?: MnWriterHost
  }
}

/** 宿主垫子是否已经注入。 */
export function hostShimPresent(): boolean {
  if (typeof window === 'undefined') return false
  const shim = window.mnwriter
  return Boolean(shim && typeof shim.call === 'function')
}

/** 页面是否运行在浮动窗口里。 */
export function inFloatingPanel(): boolean {
  if (typeof window === 'undefined') return false
  if (typeof window.mn?.call !== 'function') return false
  return !hostShimPresent()
}