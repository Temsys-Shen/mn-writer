/**
 * 形态切换前的落盘。
 *
 * 切换会打开另一份页面，那份页面从存储读数据。
 * 本侧没写盘的内容对方读不到，因此切换前先把内容写盘并等写入结束。
 */

import { useCallback, useRef } from 'react'
import { flushStorage } from '../lib/storage'

export interface SurfaceGuard {
  /** 切换前执行：写盘并等写入结束。 */
  guard: () => Promise<void>
  /** 登记本侧的写盘函数。 */
  bind: (flushSave: () => void) => void
}

export function useSurfaceGuard(): SurfaceGuard {
  const flushRef = useRef<() => void>(() => undefined)

  const bind = useCallback((flushSave: () => void) => {
    flushRef.current = flushSave
  }, [])

  const guard = useCallback(async () => {
    flushRef.current()
    await flushStorage()
  }, [])

  return { guard, bind }
}
