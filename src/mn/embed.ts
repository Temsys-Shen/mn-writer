/**
 * 界面形态。
 *
 * floating 为浮动窗口，embedded 为嵌入脑图区域的视图。
 * 两种形态共用同一份页面代码与同一份文稿数据。
 */

import { hostCall, hostOn } from './host'

export type SurfaceMode = 'floating' | 'embedded'

export interface EmbedState {
  mode: SurfaceMode
  /** 脑图区视图是否已建立。 */
  open: boolean
  /** 脑图区是否存在。脑图区存在时才能切到嵌入形态。 */
  available: boolean
}

let currentMode: SurfaceMode = 'floating'
/** 宿主是否已经给出形态。没有确定之前不渲染具体布局。 */
let resolved = false
const modeListeners = new Set<(mode: SurfaceMode) => void>()

/** 订阅形态变化。 */
export function onModeChange(listener: (mode: SurfaceMode) => void): () => void {
  modeListeners.add(listener)
  return () => {
    modeListeners.delete(listener)
  }
}

function setMode(mode: SurfaceMode): void {
  if (mode === currentMode) return
  currentMode = mode
  resolved = true
  for (const listener of modeListeners) listener(mode)
}

/** 当前的界面形态。 */
export function currentSurfaceMode(): SurfaceMode {
  return currentMode
}

/** 形态是否已经由宿主确定。 */
export function surfaceResolved(): boolean {
  return resolved
}

/** 读取宿主给出的形态。 */
export async function readEmbedState(): Promise<EmbedState> {
  try {
    const state = await hostCall<EmbedState>('embed:state')
    setMode(state?.mode === 'embedded' ? 'embedded' : 'floating')
    return {
      mode: currentMode,
      open: Boolean(state?.open),
      available: Boolean(state?.available),
    }
  } catch {
    return { mode: currentMode, open: false, available: false }
  } finally {
    resolved = true
  }
}

/** 进入脑图区形态。 */
export async function enterEmbedded(): Promise<boolean> {
  resolved = false
  try {
    const result = await hostCall<{ ok?: boolean }>('embed:enter')
    if (result?.ok) setMode('embedded')
    return Boolean(result?.ok)
  } catch {
    return false
  }
}

/** 回到浮动窗口形态。 */
export async function exitEmbedded(): Promise<boolean> {
  resolved = false
  try {
    const result = await hostCall<{ ok?: boolean }>('embed:exit')
    if (result?.ok) setMode('floating')
    return Boolean(result?.ok)
  } catch {
    return false
  }
}

/** 在两种形态之间切换。 */
export async function toggleSurface(): Promise<SurfaceMode> {
  if (currentMode === 'embedded') {
    await exitEmbedded()
  } else {
    await enterEmbedded()
  }
  return currentMode
}

/** 订阅宿主推来的形态变化。 */
export function bindSurfaceEvents(): () => void {
  return hostOn('embed', (data) => {
    const payload = data as { mode?: SurfaceMode }
    if (payload?.mode === 'embedded' || payload?.mode === 'floating') {
      setMode(payload.mode)
    }
  })
}