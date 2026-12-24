/**
 * 界面提示。
 *
 * 结果提示与等待提示分开管理。
 * 等待提示由任务本身关闭，不按固定时长消失，
 * 否则等待摘录创建时提示会先没掉，用户看不到后续结果。
 */

import { useEffect, useState } from 'react'
import { subscribeToast } from '../lib/toast'

/** 结果提示自动消失的时长。 */
const TOAST_DURATION = 1_800

export interface HintControl {
  /** 当前要显示的提示文字。 */
  hint: string | null
  /** 当前要显示的等待提示文字。 */
  pending: string | null
  /** 显示结果提示。 */
  setToast: (message: string) => void
  /** 设置等待提示，传空值表示等待结束。 */
  setPending: (message: string | null) => void
}

export function useHints(): HintControl {
  const [toast, setToast] = useState<string | null>(null)
  const [pending, setPending] = useState<string | null>(null)

  useEffect(() => subscribeToast(setToast), [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), TOAST_DURATION)
    return () => window.clearTimeout(timer)
  }, [toast])

  return { hint: toast, pending, setToast, setPending }
}
