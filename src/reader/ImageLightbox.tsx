import { RotateCcw, Sun, X, ZoomIn, ZoomOut } from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type WheelEvent,
} from 'react'
import { sanitizeSvg, sanitizeText } from '../security/sanitizer'

export type LightboxVisual =
  | {
      kind: 'img'
      src: string
      alt: string
      isTransparent: boolean
    }
  | {
      kind: 'svg'
      markup: string
      alt: string
      isTransparent: true
    }

interface ImageLightboxProps {
  visual: LightboxVisual
  onClose: () => void
}

const MIN_ZOOM = 1
const MAX_ZOOM = 4
const ZOOM_STEP = 0.25

export function ImageLightbox({ visual, onClose }: ImageLightboxProps) {
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [lightMatte, setLightMatte] = useState(
    visual.kind === 'svg' || visual.isTransparent,
  )
  const dragStartRef = useRef<{
    pointerX: number
    pointerY: number
    originX: number
    originY: number
  } | null>(null)

  const displaySrc = useMemo(() => {
    if (visual.kind === 'img') {
      return visual.src
    }
    const cleanSvg = sanitizeSvg(visual.markup)
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`
  }, [visual])

  const caption = sanitizeText(visual.alt)

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === '+' || event.key === '=') {
        setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))
      } else if (event.key === '-') {
        setZoom((z) => {
          const next = Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2)))
          if (next === 1) setOffset({ x: 0, y: 0 })
          return next
        })
      } else if (event.key === '0') {
        setZoom(1)
        setOffset({ x: 0, y: 0 })
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [onClose])

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault()
    const delta = event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP
    setZoom((prev) => {
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((prev + delta).toFixed(2))))
      if (next === 1) setOffset({ x: 0, y: 0 })
      return next
    })
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return
    event.currentTarget.setPointerCapture(event.pointerId)
    dragStartRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      originX: offset.x,
      originY: offset.y,
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current
    if (!start) return
    setOffset({
      x: start.originX + (event.clientX - start.pointerX),
      y: start.originY + (event.clientY - start.pointerY),
    })
  }

  const handlePointerUp = () => {
    dragStartRef.current = null
  }

  const resetView = () => {
    setZoom(1)
    setOffset({ x: 0, y: 0 })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-forest-bg/95 text-forest-text backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={caption || 'Zoomed image viewer'}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-forest-border bg-forest-bg/90 px-4 py-2.5 text-xs">
        <div className="min-w-0 truncate text-forest-muted">
          {caption || (visual.kind === 'svg' ? 'Diagram preview' : 'Image preview')}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLightMatte((prev) => !prev)}
            aria-pressed={lightMatte}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium transition-colors ${
              lightMatte
                ? 'border-status-warn-border bg-status-warn-bg text-status-warn'
                : 'border-forest-border bg-forest-surface text-forest-muted hover:bg-forest-elevated'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            Light matte
          </button>

          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom <= MIN_ZOOM}
            onClick={() =>
              setZoom((z) => {
                const next = Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2)))
                if (next === 1) setOffset({ x: 0, y: 0 })
                return next
              })
            }
            className="rounded-md border border-forest-border bg-forest-surface p-1.5 text-forest-text hover:bg-forest-elevated disabled:opacity-40"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-[3.25rem] text-center tabular-nums text-forest-muted">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom >= MAX_ZOOM}
            onClick={() =>
              setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))
            }
            className="rounded-md border border-forest-border bg-forest-surface p-1.5 text-forest-text hover:bg-forest-elevated disabled:opacity-40"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Reset zoom"
            onClick={resetView}
            className="rounded-md border border-forest-border bg-forest-surface p-1.5 text-forest-text hover:bg-forest-elevated"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Close lightbox"
            onClick={onClose}
            className="ml-1 rounded-md border border-forest-border bg-forest-surface p-1.5 text-forest-text hover:bg-forest-elevated"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        className={`relative flex flex-1 items-center justify-center overflow-hidden p-6 select-none ${
          zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-out'
        }`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={(e) => {
          if (e.target === e.currentTarget && zoom === 1) {
            onClose()
          }
        }}
      >
        <div
          className={`max-h-full max-w-full rounded-xl transition-colors ${
            lightMatte ? 'bg-slate-100 p-4 shadow-2xl' : ''
          }`}
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
        >
          <img
            src={displaySrc}
            alt={caption || 'Book figure'}
            draggable={false}
            className="block max-h-[82vh] max-w-[88vw] object-contain"
          />
        </div>
      </div>

      {caption && (
        <div className="shrink-0 border-t border-forest-border/80 bg-forest-bg/90 px-4 py-2 text-center text-xs text-forest-muted">
          {caption}
        </div>
      )}
    </div>
  )
}
