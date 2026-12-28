/**
 * 文稿行的手势状态机。
 *
 * 一行文稿上同时存在三种意图：左右轻扫打开动作抽屉、长按浮起后拖拽归档、单击选中。
 * 三者共用一根手指，必须由同一个状态机裁决，否则会互相串扰。
 *
 * 裁决规则：
 * - 起始 8 像素内允许抖动，不做判断。
 * - 一旦位移超过 8 像素，立刻取消长按计时器，方向就此锁定，不再改判。
 * - 水平方向占优（横向位移大于纵向位移 1.15 倍）判为轻扫。
 * - 纵向方向占优时，鼠标判为拖拽（桌面端直接抓取），触屏判为列表滚动，交回浏览器。
 * - 长按计时器到期且期间没有移动，判为拖拽。
 *
 * 状态一旦锁定就只走到底，因此轻扫永远不会同时触发拖拽。
 */

export type RowGesturePhase = 'idle' | 'pending' | 'swipe' | 'drag' | 'scroll'

/** 判定方向前允许的手指抖动范围。 */
const JITTER_TOLERANCE = 8

/** 横向位移相对纵向位移需要占据的优势倍数。 */
const HORIZONTAL_DOMINANCE = 1.15

/** 长按进入拖拽所需的时间。 */
export const HOLD_TO_DRAG_DELAY = 260

/** 轻扫展开动作抽屉时的位移。 */
export const SWIPE_OPEN_OFFSET = 128

/** 轻扫吸附到展开或收起的判定阈值。 */
export const SWIPE_SNAP_THRESHOLD = 52

/** 向右轻扫展开「加标签」时的位移，只够一个按钮的宽度。 */
export const SWIPE_TAG_OFFSET = 64

/** 单指指针事件。 */
export interface PointerSample {
  pointerId: number
  clientX: number
  clientY: number
  pointerType: string
  button?: number
}

export interface RowGestureInput {
  /** 当前是否已经处于拖拽态。 */
  dragging: boolean
  /** 触发事件的元素是否在按钮或链接上。 */
  onControl: boolean
}

export interface RowGestureDecision {
  phase: RowGesturePhase
  /** 是否应当启动长按计时器。 */
  startHoldTimer: boolean
  /** 是否应当中止长按计时器。 */
  cancelHoldTimer: boolean
  /** 是否应当接管指针捕获。 */
  capture: boolean
  /** 是否应当阻止默认行为，避免页面跟着滚动。 */
  preventDefault: boolean
}

/** 什么都不做。 */
const IDLE: RowGestureDecision = {
  phase: 'idle',
  startHoldTimer: false,
  cancelHoldTimer: false,
  capture: false,
  preventDefault: false,
}

/**
 * 根据一次指针事件推导手势状态。
 *
 * 纯函数，便于单独推理与测试。
 */
export function decideRowGesture(
  phase: RowGesturePhase,
  origin: { x: number; y: number },
  sample: PointerSample,
  input: RowGestureInput,
): RowGestureDecision {
  if (input.dragging) {
    return {
      phase: 'drag',
      startHoldTimer: false,
      cancelHoldTimer: true,
      capture: true,
      preventDefault: true,
    }
  }

  if (phase === 'idle') {
    // 鼠标右键交给上下文菜单，触屏不区分按键。
    if (sample.button === 2) return IDLE
    // 按钮与链接上的点击交回浏览器，避免抢走操作。
    if (input.onControl) return IDLE
    return {
      phase: 'pending',
      startHoldTimer: true,
      cancelHoldTimer: false,
      capture: false,
      preventDefault: false,
    }
  }

  if (phase !== 'pending') {
    // 轻扫、拖拽与滚动都已锁定方向，只继续执行当前意图。
    const locked = phase === 'scroll'
    return {
      phase,
      startHoldTimer: false,
      cancelHoldTimer: phase === 'swipe' || phase === 'drag',
      capture: phase === 'swipe' || phase === 'drag',
      preventDefault: !locked,
    }
  }

  const deltaX = sample.clientX - origin.x
  const deltaY = sample.clientY - origin.y
  if (Math.hypot(deltaX, deltaY) < JITTER_TOLERANCE) {
    // 仍在抖动范围内，保持待定状态。
    return {
      phase: 'pending',
      startHoldTimer: false,
      cancelHoldTimer: false,
      capture: false,
      preventDefault: false,
    }
  }

  // 位移已经明确，长按计时器必须立刻取消，这是轻扫与拖拽互斥的关键。
  if (Math.abs(deltaX) >= Math.abs(deltaY) * HORIZONTAL_DOMINANCE) {
    return {
      phase: 'swipe',
      startHoldTimer: false,
      cancelHoldTimer: true,
      capture: true,
      preventDefault: true,
    }
  }

  if (sample.pointerType === 'mouse') {
    // 桌面端按住鼠标上下拖动即抓取文稿。
    return {
      phase: 'drag',
      startHoldTimer: false,
      cancelHoldTimer: true,
      capture: true,
      preventDefault: true,
    }
  }

  // 触屏纵向移动交回列表滚动。
  return {
    phase: 'scroll',
    startHoldTimer: false,
    cancelHoldTimer: true,
    capture: false,
    preventDefault: false,
  }
}

/** 轻扫结束后的吸附位置。 */
export function snapSwipeOffset(offset: number): number {
  if (offset < -SWIPE_SNAP_THRESHOLD) return -SWIPE_OPEN_OFFSET
  if (offset > SWIPE_SNAP_THRESHOLD) return SWIPE_TAG_OFFSET
  return 0
}

/** 轻扫过程中的阻尼，越过展开宽度后位移明显变慢。 */
export function dampSwipeOffset(offset: number): number {
  // 两个方向都有上限：向左只露出动作抽屉，向右只露出一个标签按钮。
  if (offset > SWIPE_TAG_OFFSET) return SWIPE_TAG_OFFSET
  if (offset < -SWIPE_OPEN_OFFSET) return -SWIPE_OPEN_OFFSET
  return offset
}
