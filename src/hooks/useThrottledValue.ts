/**
 * 节流后的值。
 *
 * 卡片按批到达，每批都重建检索索引会把主线程占满。
 * 这里按固定间隔放行一次，不因为新值到来而推迟，
 * 批次再多也只重建少量次。
 */

import { useEffect, useRef, useState } from 'react'

export function useThrottledValue<T>(value: T, interval = 400): T {
  const [throttled, setThrottled] = useState(value)
  const latest = useRef(value)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    latest.current = value
    // 已经放行过同样的值时不必再等一个间隔。
    if (Object.is(throttled, value)) return
    // 计时器在跑时不重置，
    // 否则持续到达的批次会把放行一直往后推，索引永远建不出来。
    if (timer.current !== null) return
    timer.current = window.setTimeout(() => {
      timer.current = null
      setThrottled(latest.current)
    }, interval)
  }, [interval, throttled, value])

  useEffect(
    () => () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current)
        timer.current = null
      }
    },
    [],
  )

  return throttled
}

/**
 * 空闲时放行的值。
 *
 * 索引重建要遍历全部卡片，代价与卡片数成正比。
 * 卡片一批批到达时每次都重建，主线程会被占满。
 * 这里等到页面空闲下来再放行，期间的值只留最新一份。
 */
export function useIdleValue<T>(value: T, timeout = 800): T {
  const [idle, setIdle] = useState(value)
  const latest = useRef(value)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    latest.current = value
    if (Object.is(idle, value)) return
    if (timer.current !== null) return
    // 有空闲回调时等它触发，没有时退回定时器。
    const idleCallback = (window as unknown as {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
    }).requestIdleCallback
    if (typeof idleCallback === 'function') {
      const handle = idleCallback(
        () => {
          timer.current = null
          setIdle(latest.current)
        },
        { timeout },
      )
      timer.current = handle
      return () => {
        timer.current = null
      }
    }
    timer.current = window.setTimeout(() => {
      timer.current = null
      setIdle(latest.current)
    }, timeout)
    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current)
        timer.current = null
      }
    }
  }, [idle, timeout, value])

  useEffect(
    () => () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current)
        timer.current = null
      }
    },
    [],
  )

  return idle
}
