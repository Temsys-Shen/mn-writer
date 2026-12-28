/**
 * 文稿行的手势钩子。
 *
 * 把轻扫、长按拖拽与点击的裁决收在一处，行组件只负责渲染。
 *
 * 关键点是事件转交：手势一旦判定为轻扫或拖拽，移动与抬起事件改由窗口接收，
 * 手指滑出行外甚至滑出侧栏也不会中断，松手时一定能落位。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  HOLD_TO_DRAG_DELAY,
  decideRowGesture,
  dampSwipeOffset,
  snapSwipeOffset,
  type RowGesturePhase,
} from '../../lib/rowGesture'

export interface RowGestureOptions {
  /** 当前是否处于展开状态，由父组件统一裁决。 */
  isOpen: boolean
  /** 展开或收起时通知父组件。 */
  onOpenChange: (open: boolean) => void
  /** 单击文稿。 */
  onSelect: () => void
  /** 长按进入拖拽，坐标为指针位置。 */
  onDragStart: (x: number, y: number) => void
  /** 拖拽移动，坐标为指针位置。 */
  onDragMove: (x: number, y: number) => void
  /** 拖拽结束，坐标为指针位置与是否真正移动过。 */
  onDragEnd: (x: number, y: number, moved: boolean) => void
}

export interface RowGesture {
  /** 横向位移，浅扫时为负值。 */
  offset: number
  /** 是否正在滑动，滑动中关掉过渡让表面紧跟手指。 */
  swiping: boolean
  /** 是否处于拖拽态。 */
  dragging: boolean
  /** 绑定到行表面的按下事件。 */
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void
  /** 绑定到行表面的移动事件。 */
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void
  /** 绑定到行表面的抬起事件。 */
  onPointerUp: (event: React.PointerEvent<HTMLElement>) => void
  /** 绑定到行表面的取消事件。 */
  onPointerCancel: (event: React.PointerEvent<HTMLElement>) => void
  /** 绑定到行表面的滚轮事件，双指横扫据此展开动作抽屉。 */
  onWheel: (event: React.WheelEvent<HTMLElement>) => void
}

export function useRowGesture({
  isOpen,
  onOpenChange,
  onSelect,
  onDragStart,
  onDragMove,
  onDragEnd,
}: RowGestureOptions): RowGesture {
  const [offset, setOffset] = useState(0)
  const [swiping, setSwiping] = useState(false)
  const [dragging, setDragging] = useState(false)

  const phaseRef = useRef<RowGesturePhase>('idle')
  const originRef = useRef({ x: 0, y: 0 })
  const pointerIdRef = useRef<number | null>(null)
  const holdTimerRef = useRef<number | null>(null)
  const dragOriginRef = useRef({ x: 0, y: 0 })
  const dragMovedRef = useRef(false)
  const offsetRef = useRef(0)
  /** 窗口级事件监听的手柄。 */
  const windowListenerRef = useRef<(() => void) | null>(null)

  // 把最新的回调记到 ref 上，窗口监听才不会读到过期的闭包。
  const handlersRef = useRef({ onOpenChange, onSelect, onDragStart, onDragMove, onDragEnd })
  useEffect(() => {
    handlersRef.current = { onOpenChange, onSelect, onDragStart, onDragMove, onDragEnd }
  }, [onDragEnd, onDragMove, onOpenChange, onDragStart, onSelect])

  const applyOffset = useCallback((next: number) => {
    offsetRef.current = next
    setOffset(next)
  }, [])

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current === null) return
    window.clearTimeout(holdTimerRef.current)
    holdTimerRef.current = null
  }, [])

  const stopWindowListener = useCallback(() => {
    if (!windowListenerRef.current) return
    windowListenerRef.current()
    windowListenerRef.current = null
  }, [])

  const beginSwipe = useCallback(
    (next: number) => {
      setSwiping(true)
      applyOffset(next)
      // 一开始轻扫就接管展开状态，原先展开的文稿行随即收起。
      handlersRef.current.onOpenChange(true)
    },
    [applyOffset],
  )

  const endSwipe = useCallback(
    (next: number) => {
      setSwiping(false)
      applyOffset(next)
    },
    [applyOffset],
  )

  /** 落位后同步展开状态，父组件据此保证同时最多展开一行。 */
  const settleSwipe = useCallback(
    (next: number) => {
      endSwipe(next)
      handlersRef.current.onOpenChange(next !== 0)
    },
    [endSwipe],
  )

  /** 拖拽态下更新坐标与移动标记。 */
  const trackDrag = useCallback((clientX: number, clientY: number) => {
    const moved = Math.hypot(
      clientX - dragOriginRef.current.x,
      clientY - dragOriginRef.current.y,
    )
    if (moved > 6) dragMovedRef.current = true
    handlersRef.current.onDragMove(clientX, clientY)
  }, [])

  const finishSwipe = useCallback(() => {
    settleSwipe(snapSwipeOffset(offsetRef.current))
  }, [settleSwipe])

  /** 双指横扫的收尾计时。 */
  const wheelTimerRef = useRef<number | null>(null)

  /** 触控板与滚轮的横向滚动驱动同一条位移通道。 */
  const onWheel = useCallback(
    (event: React.WheelEvent<HTMLElement>) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
      event.preventDefault()
      // 触控板横向滚动的方向与手指相反，取负号让抽屉跟着手指走。
      beginSwipe(dampSwipeOffset(offsetRef.current - event.deltaX))
      if (wheelTimerRef.current !== null) window.clearTimeout(wheelTimerRef.current)
      wheelTimerRef.current = window.setTimeout(() => {
        wheelTimerRef.current = null
        finishSwipe()
      }, 140)
    },
    [beginSwipe, finishSwipe],
  )

  // 其他文稿展开以后，这一行收到收起指令并归位。
  useEffect(() => {
    if (isOpen || offsetRef.current === 0) return
    setSwiping(false)
    endSwipe(0)
  }, [endSwipe, isOpen])

  // 指针在行外松开、窗口失焦时也要收掉拖拽态，投放提示不能留在屏幕上。
  useEffect(() => {
    const reset = () => {
      if (phaseRef.current !== 'drag') return
      phaseRef.current = 'idle'
      setDragging(false)
      handlersRef.current.onDragEnd(0, 0, false)
    }
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('blur', reset)
    }
  }, [])

  /** 把手势事件转交给窗口，手指滑出行外也不会中断。 */
  const listenOnWindow = useCallback(() => {
    if (windowListenerRef.current) return
    const move = (event: PointerEvent) => {
      if (pointerIdRef.current !== event.pointerId) return
      if (phaseRef.current === 'swipe') {
        event.preventDefault()
        beginSwipe(dampSwipeOffset(event.clientX - originRef.current.x))
        return
      }
      if (phaseRef.current === 'drag') {
        event.preventDefault()
        trackDrag(event.clientX, event.clientY)
      }
    }
    const up = (event: PointerEvent) => {
      if (pointerIdRef.current !== event.pointerId) return
      stopWindowListener()
      pointerIdRef.current = null
      clearHoldTimer()

      const phase = phaseRef.current
      if (phase === 'swipe') {
        phaseRef.current = 'idle'
        finishSwipe()
        return
      }
      if (phase === 'drag') {
        phaseRef.current = 'idle'
        setDragging(false)
        handlersRef.current.onDragEnd(event.clientX, event.clientY, dragMovedRef.current)
        return
      }
      phaseRef.current = 'idle'
      if (offsetRef.current !== 0) {
        settleSwipe(0)
        return
      }
      handlersRef.current.onSelect()
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    windowListenerRef.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [beginSwipe, clearHoldTimer, settleSwipe, finishSwipe, stopWindowListener, trackDrag])

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const target = event.target as HTMLElement
      const decision = decideRowGesture(
        phaseRef.current,
        originRef.current,
        {
          pointerId: event.pointerId,
          clientX: event.clientX,
          clientY: event.clientY,
          pointerType: event.pointerType,
          button: event.button,
        },
        { dragging, onControl: Boolean(target.closest('button, a, input')) },
      )

      if (decision.phase === 'idle') return

      phaseRef.current = decision.phase
      pointerIdRef.current = event.pointerId
      originRef.current = { x: event.clientX, y: event.clientY }

      if (decision.startHoldTimer) {
        clearHoldTimer()
        holdTimerRef.current = window.setTimeout(() => {
          holdTimerRef.current = null
          if (phaseRef.current !== 'pending') return
          phaseRef.current = 'drag'
          setDragging(true)
          dragOriginRef.current = { x: event.clientX, y: event.clientY }
          dragMovedRef.current = false
          applyOffset(0)
          handlersRef.current.onOpenChange(false)
          handlersRef.current.onDragStart(event.clientX, event.clientY)
        }, HOLD_TO_DRAG_DELAY)
      }
    },
    [applyOffset, clearHoldTimer, dragging],
  )

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== event.pointerId) return
      const decision = decideRowGesture(
        phaseRef.current,
        originRef.current,
        {
          pointerId: event.pointerId,
          clientX: event.clientX,
          clientY: event.clientY,
          pointerType: event.pointerType,
          button: event.button,
        },
        { dragging, onControl: false },
      )

      if (decision.phase !== phaseRef.current) {
        phaseRef.current = decision.phase
        if (decision.cancelHoldTimer) clearHoldTimer()
      }

      if (decision.phase === 'swipe') {
        event.preventDefault()
        beginSwipe(dampSwipeOffset(event.clientX - originRef.current.x))
        // 手指滑出卡片范围后，事件改由窗口接收，松手仍然能落位。
        listenOnWindow()
        return
      }

      if (decision.phase === 'drag') {
        event.preventDefault()
        trackDrag(event.clientX, event.clientY)
      }
    },
    [beginSwipe, clearHoldTimer, dragging, listenOnWindow, trackDrag],
  )

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== event.pointerId) return
      pointerIdRef.current = null
      clearHoldTimer()
      stopWindowListener()

      const phase = phaseRef.current
      if (phase === 'swipe') {
        phaseRef.current = 'idle'
        finishSwipe()
        return
      }
      if (phase === 'drag') {
        phaseRef.current = 'idle'
        setDragging(false)
        handlersRef.current.onDragEnd(event.clientX, event.clientY, dragMovedRef.current)
        return
      }
      if (phase === 'pending') {
        phaseRef.current = 'idle'
        // 已经滑开的行先收回，未滑开的行才是选中。
        if (offsetRef.current !== 0) {
          settleSwipe(0)
          return
        }
        handlersRef.current.onSelect()
      }
    },
    [clearHoldTimer, settleSwipe, finishSwipe, stopWindowListener],
  )

  const onPointerCancel = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== event.pointerId) return
      pointerIdRef.current = null
      clearHoldTimer()
      stopWindowListener()
      phaseRef.current = 'idle'
      setDragging(false)
      setSwiping(false)
      settleSwipe(0)
    },
    [clearHoldTimer, settleSwipe, stopWindowListener],
  )

  useEffect(() => {
    return () => {
      clearHoldTimer()
      stopWindowListener()
    }
  }, [clearHoldTimer, stopWindowListener])

  return { offset, swiping, dragging, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onWheel }
}
