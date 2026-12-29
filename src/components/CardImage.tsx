import { useState, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import { attributesToProps, Element, type HTMLReactParserOptions } from 'html-react-parser'
import { ImagePreview } from './ImagePreview'

/** 卡片媒体、摘录正文和批注共用图片入口。 */
export function CardImage({ src, alt = '', onError, ...props }: ComponentProps<'img'>) {
  const [preview, setPreview] = useState<string | null>(null)
  const [failed, setFailed] = useState<string>()
  const previewable = Boolean(src) && failed !== src

  const open = (image: HTMLImageElement) => {
    if (!image.naturalWidth) return
    image.focus({ preventScroll: true })
    setPreview(image.currentSrc || image.src)
  }

  return (
    <>
      <img
        {...props}
        src={src || undefined}
        alt={alt}
        draggable={false}
        className={`${props.className ?? ''}${previewable ? ' mn-card-previewable-image' : ''}`.trim()}
        role={previewable ? 'button' : undefined}
        tabIndex={previewable ? 0 : undefined}
        aria-label={previewable ? (alt ? `预览图片：${alt}` : '预览图片') : undefined}
        aria-haspopup={previewable ? 'dialog' : undefined}
        onError={(event) => {
          setFailed(src)
          onError?.(event)
        }}
        onClick={(event) => {
          if (!previewable || !event.currentTarget.naturalWidth) return
          event.preventDefault()
          event.stopPropagation()
          open(event.currentTarget)
        }}
        onKeyDown={(event) => {
          if (!previewable || (event.key !== 'Enter' && event.key !== ' ')) return
          event.preventDefault()
          event.stopPropagation()
          open(event.currentTarget)
        }}
      />
      {preview && createPortal(
        <ImagePreview src={preview} alt={alt} onClose={() => setPreview(null)} />,
        document.body,
      )}
    </>
  )
}

export const cardImageParserOptions: HTMLReactParserOptions = {
  replace(node) {
    if (node instanceof Element && node.name === 'img') {
      return <CardImage {...attributesToProps(node.attribs, 'img')} />
    }
  },
}
