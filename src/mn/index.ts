import type { MnAdapter } from '../types'
import { createBridgeAdapter } from './bridge'
import { createMockAdapter } from './mock'
import { nativeBridgeAvailable } from './native'

let adapter: MnAdapter | null = null

export function getAdapter(): MnAdapter {
  if (!adapter) {
    adapter =
      (typeof window !== 'undefined' && Boolean(window.mn)) || nativeBridgeAvailable()
        ? createBridgeAdapter()
        : createMockAdapter()
  }
  return adapter
}
