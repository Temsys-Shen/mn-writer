import { hostShimPresent, inFloatingPanel } from './hostShim'

/**
 * 页面与 MarginNote 之间的统一入口。
 *
 * 浮动窗口有 window.mn，嵌入脑图区的视图没有。
 * 嵌入视图的请求经由自定义协议交给原生层，原生层再转给隐藏状态的浮动面板代为调用。
 * 两种环境对上层代码是同一套接口。
 */

export interface HostRequest {
  method?: 'GET' | 'POST'
  body?: unknown
}

const REQUEST_TIMEOUT = 15_000
const READY_TIMEOUT = 8_000
/** 重发请求的间隔。原生层按请求编号去重，重发不会重复执行。 */
const RESEND_INTERVAL = 1_200

/** 宿主垫子是否就绪。 */
let hostReady = false
let hostWaiters: Array<(ready: boolean) => void> = []

/** 请求与响应的配对表，键是请求编号。 */
const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()

/** 事件订阅表。 */
const listeners = new Map<string, Set<(data: unknown) => void>>()

function notifyReady(): void {
  hostReady = true
  const waiters = hostWaiters
  hostWaiters = []
  for (const waiter of waiters) waiter(true)
}

/**
 * 等待宿主垫子就绪。
 *
 * 浮动窗口有 window.mn，立即可用。
 * 嵌入视图先向原生层报到，原生层注入垫子，这里等垫子出现。
 */
export function waitForHost(timeout = READY_TIMEOUT): Promise<boolean> {
  if (hostReady) return Promise.resolve(true)
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (hasNativeBridge()) {
    serveProxyRequests()
    notifyReady()
    return Promise.resolve(true)
  }
  reportReady()
  return new Promise((resolve) => {
    const deadline = Date.now() + timeout
    const settle = (ready: boolean) => {
      window.clearInterval(timer)
      resolve(ready)
    }
    const timer = window.setInterval(() => {
      if (hostShimPresent()) {
        // 垫子到位后，把先前没能绑上的事件补上。
        for (const event of listeners.keys()) bindNativeEvent(event)
        notifyReady()
        settle(true)
        return
      }
      if (Date.now() >= deadline) {
        settle(false)
        return
      }
      // 原生层可能还没准备好，反复报到直到垫子出现。
      reportReady()
    }, 60)
    hostWaiters.push(settle)
  })
}

/**
 * 页面收到原生层消息时的入口。
 *
 * 嵌入视图里由原生层注入的垫子调用，浮动态里由 window.mn 的事件机制调用。
 */
export function receiveHostMessage(message: unknown): void {
  if (!message || typeof message !== 'object') return
  const data = message as {
    id?: string
    ok?: boolean
    result?: unknown
    error?: string
    event?: string
    data?: unknown
  }
  if (typeof data.event === 'string') {
    const set = listeners.get(data.event)
    if (set) for (const handler of set) handler(data.data)
    return
  }
  if (typeof data.id !== 'string') return
  const entry = pending.get(data.id)
  if (!entry) return
  pending.delete(data.id)
  if (data.ok === false) {
    entry.reject(new Error(data.error || '宿主调用失败'))
    return
  }
  entry.resolve(data.result)
}

/**
 * 通过原生层发起调用。
 *
 * 请求走自定义协议，原生层处理完再把结果送回，
 * 因此这里登记一条待回应项，收到结果时兑现。
 */
function callThroughHost<T>(name: string, payload?: unknown): Promise<T> {
  const host = typeof window === 'undefined' ? undefined : window.mnwriter
  if (!host || typeof host.call !== 'function') {
    return Promise.reject(new Error('当前视图没有 MarginNote 通道'))
  }
  const id = `h${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
  ensureReplyListener()
  const body = encodeURIComponent(
    JSON.stringify({ kind: 'call', id, name, payload: payload ?? null }),
  )
  return new Promise<T>((resolve, reject) => {
    const timer = window.setInterval(() => {
      if (!pending.has(id)) {
        window.clearInterval(timer)
        return
      }
      // 消息没有收到回应时重发，编号不变，原生层按编号去重，
      // 摘录创建这类会消耗选区的操作只会执行一次。
      try {
        window.location.href = `mnwriter://m?${body}`
      } catch {
        // 发送失败时等下一次重试。
      }
    }, RESEND_INTERVAL)
    pending.set(id, {
      resolve: (value) => {
        window.clearInterval(timer)
        resolve(value as T)
      },
      reject: (error) => {
        window.clearInterval(timer)
        reject(error)
      },
    })
    try {
      window.location.href = `mnwriter://m?${body}`
    } catch (error) {
      pending.delete(id)
      window.clearInterval(timer)
      reject(error instanceof Error ? error : new Error(String(error)))
    }
  })
}

/**
 * 请求原生的命令。
 *
 * 原生侧直接处理的命令同步返回；需要转交浮动面板的命令先返回一个受理标记，
 * 结果由 host:reply 事件补上。
 */

/** 浮动窗口是否有 window.mn。 */
export function hasNativeBridge(): boolean {
  return inFloatingPanel()
}

/**
 * 调用原生层命令。
 *
 * 浮动态直接走 window.mn.call，嵌入态走宿主垫子。
 */
export function hostCall<T>(name: string, payload?: unknown, timeout = REQUEST_TIMEOUT): Promise<T> {
  if (hasNativeBridge()) {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(`原生调用 ${name} 超时`)), timeout)
      window.mn
        .call<T>(name, payload)
        .then((value) => {
          window.clearTimeout(timer)
          resolve(value)
        })
        .catch((error: unknown) => {
          window.clearTimeout(timer)
          reject(error)
        })
    })
  }
  return callThroughHost<T>(name, payload)
}

/**
 * 调用网页桥接口。
 *
 * 浮动态直接走 mn.api，嵌入态由原生层转交浮动面板代为调用。
 */
export function hostApi<T>(path: string, options?: HostRequest, timeout = REQUEST_TIMEOUT): Promise<T> {
  if (hasNativeBridge() && typeof window.mn.api === 'function') {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(`读取 ${path} 超时`)), timeout)
      window.mn
        .api<T & MnResponse<T>>(path, options as RequestInit | undefined)
        .then((value) => {
          window.clearTimeout(timer)
          if (value && typeof value === 'object' && 'error' in value && value.error) {
            reject(new Error(value.error.message || value.error.code))
            return
          }
          resolve(value as T)
        })
        .catch((error: unknown) => {
          window.clearTimeout(timer)
          reject(error)
        })
    })
  }
  // 嵌入态走代理，由浮动面板代为调用。
  // 原生层先返回受理标记，实际结果由回复事件补上。
  return callThroughHost<MnResponse<T> | { pending?: string }>('host:proxy', {
    id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: 'host:api',
    payload: { path, options },
  }).then((value) => {
    const result = value as MnResponse<T> | { pending?: string }
    if (result && typeof result === 'object' && 'pending' in result && result.pending) {
      return waitForReply<T>(result.pending)
    }
    const response = result as MnResponse<T>
    if (response && typeof response === 'object' && 'error' in response && response.error) {
      throw new Error(response.error.message || response.error.code)
    }
    return response as T
  })
}

/** 把宿主送来的结果分发给等待中的请求。 */
function handleReply(message: unknown): void {
  if (!message || typeof message !== 'object') return
  const data = message as { id?: string; ok?: boolean; result?: unknown; error?: string }
  if (typeof data.id !== 'string') return
  const entry = pending.get(data.id)
  if (!entry) return
  pending.delete(data.id)
  if (data.ok === false) {
    entry.reject(new Error(data.error || '宿主调用失败'))
    return
  }
  entry.resolve(data.result)
}

/**
 * 浮动窗口代为调用网页桥。
 *
 * 嵌入脑图区的视图访问不到网页桥，
 * 原生层把请求转给隐藏状态的浮动窗口，由这里的页面完成调用并把结果送回。
 */
let proxyRequestsBound = false

function serveProxyRequests(): void {
  if (typeof window === 'undefined') return
  if (typeof window.mn?.on !== 'function') return
  if (proxyRequestsBound) return
  proxyRequestsBound = true
  window.mn.on('host', (data: unknown) => {
    const payload = data as { action?: string; request?: { id?: string; name?: string; payload?: unknown } }
    if (payload?.action !== 'request') return
    const request = payload.request
    if (!request?.id || !request.name) return
    const reply = { id: request.id }
    const body = request.payload as {
      path?: string
      options?: { method?: 'GET' | 'POST'; body?: unknown }
    }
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

/**
 * 等待代理请求的结果。
 *
 * 原生层转交浮动面板后先返回受理标记，结果稍后由回复事件送达。
 */
function waitForReply<T>(pendingId: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(pendingId)
      reject(new Error('宿主代理请求超时'))
    }, REQUEST_TIMEOUT)
    pending.set(pendingId, {
      resolve: (value) => {
        window.clearTimeout(timer)
        resolve(value as T)
      },
      reject: (error) => {
        window.clearTimeout(timer)
        reject(error)
      },
    })
  })
}

/**
 * 订阅宿主事件。两种环境统一走这里。
 *
 * 浮动窗口直接用 window.mn.on，
 * 嵌入视图订阅垫子的事件通道，由原生层转发。
 */
export function hostOn(event: string, handler: (data: unknown) => void): () => void {
  let set = listeners.get(event)
  if (!set) {
    set = new Set()
    listeners.set(event, set)
  }
  set.add(handler)
  bindNativeEvent(event)
  return () => {
    set?.delete(handler)
  }
}

/** 已经转接过的事件，避免重复订阅宿主通道。 */
const boundEvents = new Set<string>()

/** 把宿主事件接到本地订阅表上。 */
function bindNativeEvent(event: string): void {
  if (boundEvents.has(event)) return
  if (hasNativeBridge() && typeof window.mn.on === 'function') {
    boundEvents.add(event)
    window.mn.on(event, (data: unknown) => {
      for (const listener of listeners.get(event) ?? []) listener(data)
    })
    return
  }
  const shim = typeof window === 'undefined' ? undefined : window.mnwriter
  if (shim && typeof shim.on === 'function') {
    boundEvents.add(event)
    shim.on(event, (data: unknown) => {
      for (const listener of listeners.get(event) ?? []) listener(data)
    })
  }
}

/** 订阅垫子的回复通道，只订阅一次。 */
let replyBound = false

function ensureReplyListener(): void {
  if (replyBound) return
  const host = typeof window === 'undefined' ? undefined : window.mnwriter
  if (!host || typeof host.on !== 'function') return
  // 垫子可能尚未注入，只有订阅成功才记为已绑定。
  host.on('reply', handleReply)
  replyBound = true
}

/** 页面准备好后向原生层报到。嵌入视图据此注入垫子。 */
export function reportReady(): void {
  if (hasNativeBridge()) {
    serveProxyRequests()
    notifyReady()
    return
  }
  if (hostShimPresent()) {
    notifyReady()
    return
  }
  try {
    // 先向原生层报到，原生层收到后注入垫子。
    // 消息格式与 mathink 一致：协议地址后接问号与 JSON 载荷。
    const payload = encodeURIComponent(JSON.stringify({ kind: 'ready' }))
    window.location.href = `mnwriter://m?${payload}`
  } catch {
    // 没有原生层时按无宿主处理。
  }
}
