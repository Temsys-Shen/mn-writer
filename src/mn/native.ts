import { hasNativeBridge, hostCall } from './host'

export interface NativeSelectionPayload {
  noteIds?: string[]
}

const NATIVE_TIMEOUT = 2_000

export function nativeBridgeAvailable(): boolean {
  return hasNativeBridge() || typeof window !== 'undefined' && Boolean(window.mnwriter)
}

export function callNative<T>(
  name: string,
  payload?: unknown,
  timeout = NATIVE_TIMEOUT,
): Promise<T> {
  return hostCall<T>(name, payload, timeout)
}

export function onNativeSelection(listener: (noteIds: string[]) => void): () => void {
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<NativeSelectionPayload>).detail
    listener(Array.isArray(detail?.noteIds) ? detail.noteIds : [])
  }
  window.addEventListener('mn:selection', handler)
  return () => window.removeEventListener('mn:selection', handler)
}
