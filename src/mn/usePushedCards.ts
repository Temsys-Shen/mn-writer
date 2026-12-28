/**
 * 原生层推来的卡片。
 *
 * 嵌入形态下页面要数据只能跳一次自定义协议，
 * 跳转会打断页面当前的脚本执行。
 * 原生层能直连数据库，
 * 因此由原生层读好再推过来，页面不必发起请求。
 */

import { useEffect } from 'react'
import { hostOn } from './host'
import { toCard, type NoteItem } from './cardShape'
import { mergeCardDetails } from './cardStore'

interface PushedCards {
  items?: NoteItem[]
}

/** 订阅原生层推来的卡片，并写进卡片存储。 */
export function usePushedCards(): void {
  useEffect(() => {
    const onPush = (data: unknown) => {
      const payload = (data ?? null) as PushedCards | null
      const list = payload?.items
      if (!Array.isArray(list) || list.length === 0) return
      mergeCardDetails(
        list
          .filter((item) => Boolean(item?.found) && Boolean(item?.noteid))
          .map((item) => toCard(item, undefined, undefined, {}, item.sourceAnchor?.bookmd5)),
      )
    }
    return hostOn('cards', onPush)
  }, [])
}
