import { Minus, Plus, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import './imagePreview.css'

interface Point {
  x: number
  y: number
}

interface ImageView extends Point {
  scale: number
}

const FIT: ImageView = { x: 0, y: 0, scale: 1 }
const MIN_SCALE = 0.25
const MAX_SCALE = 8
const STEP = 1.25

function center(first: Point, second: Point): Point {
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
}

function moveView(view: ImageView, from: Point, to: Point, factor: number): ImageView {
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor))
  const ratio = scale / view.scale
  return {
    scale,
    x: to.x - (from.x - view.x) * ratio,
    y: to.y - (from.y - view.y) * ratio,
  }
}

function pointerPosition(element: HTMLElement, event: { clientX: number; clientY: number }): Point {
  const bounds = element.getBoundingClientRect()
  return {
    x: event.clientX - bounds.left - bounds.width / 2,
    y: event.clientY - bounds.top - bounds.height / 2,
  }
}

export function ImagePreview({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sourceRef = useRef<HTMLImageElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const [view, setView] = useState(FIT)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [holding, setHolding] = useState(false)

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setViewport({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const image = sourceRef.current
    const { width, height } = viewport
    if (!canvas || !image || !width || !height || status !== 'ready') return
    const context = canvas.getContext('2d')
    if (!context) return

    const pixels = window.devicePixelRatio || 1
    const pixelWidth = Math.round(width * pixels)
    const pixelHeight = Math.round(height * pixels)
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight
    const fit = Math.min(width / image.naturalWidth, height / image.naturalHeight, 1)
    const imageWidth = image.naturalWidth * fit * view.scale
    const imageHeight = image.naturalHeight * fit * view.scale
    context.setTransform(pixels, 0, 0, pixels, 0, 0)
    context.clearRect(0, 0, width, height)
    context.drawImage(
      image,
      (width - imageWidth) / 2 + view.x,
      (height - imageHeight) / 2 + view.y,
      imageWidth,
      imageHeight,
    )
  }, [status, view, viewport])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || status !== 'ready') return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const at = pointerPosition(canvas, event)
      const delta = event.deltaMode === 0 ? event.deltaY : event.deltaY * 20
      setView((current) => moveView(current, at, at, Math.exp(-delta * 0.002)))
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [status])

  const zoom = (factor: number) => setView((current) => moveView(current, FIT, FIT, factor))

  const startPointer = (event: PointerEvent<HTMLCanvasElement>) => {
    if (status !== 'ready' || event.button !== 0 || pointers.current.size >= 2) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, pointerPosition(event.currentTarget, event))
    setHolding(true)
  }

  const movePointer = (event: PointerEvent<HTMLCanvasElement>) => {
    const previous = pointers.current.get(event.pointerId)
    if (!previous) return
    const next = pointerPosition(event.currentTarget, event)
    pointers.current.set(event.pointerId, next)
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1]
    if (!other) {
      setView((current) => moveView(current, previous, next, 1))
      return
    }
    const before = Math.hypot(previous.x - other.x, previous.y - other.y)
    const after = Math.hypot(next.x - other.x, next.y - other.y)
    setView((current) => moveView(current, center(previous, other), center(next, other),
      before > 0 ? after / before : 1))
  }

  const endPointer = (event: PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(event.pointerId)
    setHolding(pointers.current.size > 0)
  }

  return (
    <dialog
      ref={dialogRef}
      className="card-image-preview"
      aria-label="图片预览"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        event.stopPropagation()
        if (event.target === event.currentTarget) onClose()
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <div className="image-preview-frame">
        <header className="image-preview-toolbar">
          <span className="image-preview-title">{alt || '图片预览'}</span>
          <div className="image-preview-controls">
            <button type="button" className="mn-icon-button" title="缩小" aria-label="缩小"
              disabled={status !== 'ready' || view.scale <= MIN_SCALE} onClick={() => zoom(1 / STEP)}>
              <Minus size={16} />
            </button>
            <button type="button" className="image-preview-scale" title="重置视图" aria-label={`缩放 ${Math.round(view.scale * 100)}%，重置视图`}
              disabled={status !== 'ready'} onClick={() => setView(FIT)}>
              {Math.round(view.scale * 100)}%
            </button>
            <button type="button" className="mn-icon-button" title="放大" aria-label="放大"
              disabled={status !== 'ready' || view.scale >= MAX_SCALE} onClick={() => zoom(STEP)}>
              <Plus size={16} />
            </button>
          </div>
          <button type="button" className="mn-icon-button" title="关闭" aria-label="关闭图片预览" onClick={onClose}>
            <X size={17} />
          </button>
        </header>
        <div className="image-preview-stage" data-ready={status === 'ready'} data-holding={holding}>
          <img ref={sourceRef} src={src} alt="" hidden onLoad={() => setStatus('ready')} onError={() => setStatus('error')} />
          <canvas ref={canvasRef} role="img" aria-label={alt || '预览图片'}
            onPointerDown={startPointer} onPointerMove={movePointer} onPointerUp={endPointer}
            onPointerCancel={endPointer} onLostPointerCapture={endPointer} />
          {status !== 'ready' && <span role="status">{status === 'loading' ? '正在读取图片…' : '图片读取失败'}</span>}
        </div>
      </div>
    </dialog>
  )
}
