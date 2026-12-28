/**
 * 浮动窗口代为调用网页桥。
 *
 * 嵌入脑图区的视图访问不到网页桥，
 * 原生层把请求转给隐藏状态的浮动窗口，
 * 由浮动窗口里的页面完成调用，再把结果送回。
 */

export interface ProxyRequestBody {
  path?: string
  options?: { method?: 'GET' | 'POST'; body?: unknown }
}

/** 已经接上宿主通道的标记。 */
let proxyRequestsBound = false

export function serveProxyRequests(): void {
  if (typeof window === 'undefined') return
  if (typeof window.mn?.on !== 'function') return
  if (proxyRequestsBound) return
  proxyRequestsBound = true
  window.mn.on('host', (data: unknown) => {
    const payload = data as {
      action?: string
      request?: { id?: string; name?: string; payload?: unknown }
    }
    if (payload?.action !== 'request') return
    const request = payload.request
    if (!request?.id || !request.name) return
    const reply = { id: request.id }
    const body = request.payload as ProxyRequestBody
    const send = (ok: boolean, result?: unknown, error?: string) => {
      void window.mn.call('host:reply', { reply: { ...reply, ok, result, error } })
    }
    if (request.name === 'host:api') {
      void window.mn
        .api(body?.path ?? '/capabilities', body?.options as RequestInit | undefined)
        .then((result) => send(true, result))
        .catch((error: unknown) => {
          send(false, undefined, error instanceof Error ? error.message : String(error))
        })
      return
    }
    void window.mn
      .call(request.name, request.payload)
      .then((result) => send(true, result))
      .catch((error: unknown) => {
        send(false, undefined, error instanceof Error ? error.message : String(error))
      })
  })
}
