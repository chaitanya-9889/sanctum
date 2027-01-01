import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  RotateCcw,
  StickyNote,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  getDocument,
  type PDFDocumentProxy,
  type PDFPageProxy,
  type RenderTask,
} from 'pdfjs-dist'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { saveProgress } from '../storage/db'
import type {
  BookRecord,
  PdfTheme,
  PendingJumpTarget,
  ReadingProgress,
} from '../types/book'
import {
  InBookSearchDrawer,
  type InBookSearchResult,
} from './InBookSearchDrawer'
import { ensurePdfWorker } from './pdfWorker'

const MIN_ZOOM = 0.5
const MAX_ZOOM = 3.0
const ZOOM_STEP = 0.25
const SEARCH_CONTEXT_RADIUS = 50
const TAP_MAX_MOVEMENT_PX = 6

function hasNonCollapsedSelection(): boolean {
  const sel = window.getSelection()
  return Boolean(sel && !sel.isCollapsed && sel.toString().trim().length > 0)
}

function isInteractivePdfTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false
  return Boolean(
    (target as Element).closest(
      'a, button, input, textarea, select, label, summary, [role="button"], [role="dialog"], [role="toolbar"], footer',
    ),
  )
}

const PDF_CANVAS_FILTERS: Record<PdfTheme, string> = {
  original: 'none',
  sepia: 'sepia(0.28) brightness(0.96) contrast(0.96)',
  dark: 'invert(0.88) hue-rotate(180deg) brightness(0.95) contrast(0.95)',
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName.toLowerCase()
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    target.isContentEditable
  )
}

export interface PdfReaderHandle {
  getCurrentPage: () => number
  goToPage: (page: number) => void
}

interface PdfReaderProps {
  book: BookRecord
  blob: Blob
  pdfTheme: PdfTheme
  backgroundColor?: string
  searchOpen: boolean
  chromeVisible?: boolean
  onToggleChrome?: () => void
  onPageTurn?: () => void
  onFooterHoverChange?: (hovered: boolean) => void
  onFooterFocusChange?: (focused: boolean) => void
  onPdfThemeChange: (nextTheme: PdfTheme) => void
  onAddPageNote: (page: number) => void
  onCloseSearch: () => void
  initialProgress?: ReadingProgress
  initialTarget?: PendingJumpTarget | null
  onProgressChange: (fraction: number, label: string, page?: number) => void
}

export const PdfReader = forwardRef<PdfReaderHandle, PdfReaderProps>(
  function PdfReader(
    {
      book,
      blob,
      pdfTheme,
      backgroundColor,
      searchOpen,
      chromeVisible = true,
      onToggleChrome,
      onPageTurn,
      onFooterHoverChange,
      onFooterFocusChange,
      onPdfThemeChange,
      onAddPageNote,
      onCloseSearch,
      initialProgress,
      initialTarget,
      onProgressChange,
    },
    ref,
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null)
    const pdfDocRef = useRef<PDFDocumentProxy | null>(null)
    const renderTaskRef = useRef<RenderTask | null>(null)
    const saveTimerRef = useRef<number | null>(null)
    const pendingProgressRef = useRef<ReadingProgress | null>(null)
    const onProgressChangeRef = useRef(onProgressChange)
    const onPageTurnRef = useRef(onPageTurn)
    const pointerStartRef = useRef<{
      x: number
      y: number
      pointerId: number
      hadSelection: boolean
    } | null>(null)
    const initialPageRef = useRef(initialTarget?.page ?? initialProgress?.page ?? 1)
    const lastComfortThemeRef = useRef<'sepia' | 'dark'>(
      pdfTheme === 'sepia' ? 'sepia' : 'dark',
    )
    const searchCancelRef = useRef(false)

    const [loading, setLoading] = useState(true)
    const [rendering, setRendering] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [totalPages, setTotalPages] = useState(0)
    const [pageNumber, setPageNumber] = useState(
      Math.max(1, initialPageRef.current),
    )
    const [pageInput, setPageInput] = useState(
      String(Math.max(1, initialPageRef.current)),
    )
    const [zoom, setZoom] = useState(1.0)

    const [searching, setSearching] = useState(false)
    const [searchProgress, setSearchProgress] = useState(0)
    const [searchResults, setSearchResults] = useState<InBookSearchResult[]>([])
    const [hasSearched, setHasSearched] = useState(false)

    const goToPage = useCallback(
      (next: number, isUserTurn = false) => {
        if (totalPages <= 0) return
        const clamped = Math.min(Math.max(1, Math.round(next)), totalPages)
        if (isUserTurn && clamped !== pageNumber) {
          onPageTurnRef.current?.()
        }
        setPageNumber(clamped)
        setPageInput(String(clamped))
      },
      [pageNumber, totalPages],
    )

    useImperativeHandle(ref, () => ({
      getCurrentPage: () => pageNumber,
      goToPage: (next: number) => goToPage(next, false),
    }))

    useEffect(() => {
      onProgressChangeRef.current = onProgressChange
    }, [onProgressChange])

    useEffect(() => {
      onPageTurnRef.current = onPageTurn
    }, [onPageTurn])

    useEffect(() => {
      if (pdfTheme === 'sepia' || pdfTheme === 'dark') {
        lastComfortThemeRef.current = pdfTheme
      }
    }, [pdfTheme])

    const flushPendingProgress = useCallback(() => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }
      const pending = pendingProgressRef.current
      if (pending) {
        pendingProgressRef.current = null
        void saveProgress(pending).catch((err: unknown) => {
          console.warn('Failed to persist PDF progress:', err)
        })
      }
    }, [])

    // Closing a tab or switching apps skips unmount, so save right away.
    useEffect(() => {
      const onHide = () => {
        if (document.visibilityState === 'hidden') flushPendingProgress()
      }
      document.addEventListener('visibilitychange', onHide)
      window.addEventListener('pagehide', flushPendingProgress)
      return () => {
        document.removeEventListener('visibilitychange', onHide)
        window.removeEventListener('pagehide', flushPendingProgress)
      }
    }, [flushPendingProgress])

    const scheduleProgressSave = useCallback((progress: ReadingProgress) => {
      pendingProgressRef.current = progress
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current)
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null
        const latest = pendingProgressRef.current
        if (latest) {
          pendingProgressRef.current = null
          void saveProgress(latest).catch((err: unknown) => {
            console.warn('Failed to persist PDF progress:', err)
          })
        }
      }, 250)
    }, [])

    const runPdfSearch = useCallback(async (query: string) => {
      const doc = pdfDocRef.current
      if (!doc) return
      const needle = query.toLowerCase()
      searchCancelRef.current = false
      setSearching(true)
      setHasSearched(true)
      setSearchProgress(0)
      setSearchResults([])

      try {
        let counter = 0
        for (let p = 1; p <= doc.numPages; p += 1) {
          if (searchCancelRef.current) break
          const page = await doc.getPage(p)
          try {
            const textContent = await page.getTextContent()
            const joined = textContent.items
              .map((item) =>
                'str' in item && typeof item.str === 'string' ? item.str : '',
              )
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim()
            const lower = joined.toLowerCase()
            let from = 0
            const pageHits: InBookSearchResult[] = []
            while (from < lower.length && pageHits.length < 3) {
              const idx = lower.indexOf(needle, from)
              if (idx === -1) break
              const preStart = Math.max(0, idx - SEARCH_CONTEXT_RADIUS)
              const postEnd = Math.min(
                joined.length,
                idx + needle.length + SEARCH_CONTEXT_RADIUS,
              )
              counter += 1
              pageHits.push({
                id: `pdf-sr-${counter}`,
                label: `Page ${p}`,
                pre: `${preStart > 0 ? '…' : ''}${joined.slice(preStart, idx)}`,
                match: joined.slice(idx, idx + needle.length),
                post: `${joined.slice(idx + needle.length, postEnd)}${postEnd < joined.length ? '…' : ''}`,
                page: p,
              })
              from = idx + needle.length
            }
            if (pageHits.length > 0) {
              setSearchResults((prev) => [...prev, ...pageHits])
            }
          } finally {
            page.cleanup()
          }
          setSearchProgress(p / doc.numPages)
        }
      } finally {
        setSearching(false)
      }
    }, [])

    const cancelPdfSearch = useCallback(() => {
      searchCancelRef.current = true
      setSearching(false)
    }, [])

    useEffect(() => {
      if (!searchOpen) {
        searchCancelRef.current = true
      }
    }, [searchOpen])

    // Load PDF document via local bundled worker
    useEffect(() => {
      let cancelled = false
      let activeLoadingTask: ReturnType<typeof getDocument> | null = null

      const loadPdf = async () => {
        setLoading(true)
        setError(null)
        try {
          ensurePdfWorker()
          const buffer = await blob.arrayBuffer()
          if (cancelled) return

          const loadingTask = getDocument({
            data: new Uint8Array(buffer),
            useSystemFonts: true,
          })
          activeLoadingTask = loadingTask
          const doc = await loadingTask.promise
          if (cancelled) {
            await loadingTask.destroy().catch(() => undefined)
            return
          }

          pdfDocRef.current = doc
          const count = doc.numPages
          setTotalPages(count)
          const restored = Math.min(
            Math.max(1, initialPageRef.current),
            Math.max(1, count),
          )
          setPageNumber(restored)
          setPageInput(String(restored))
          setLoading(false)
        } catch (err: unknown) {
          if (!cancelled) {
            const message =
              err instanceof Error
                ? err.message
                : 'Unable to open this PDF document.'
            setError(message)
            setLoading(false)
          }
        }
      }

      void loadPdf()

      return () => {
        cancelled = true
        searchCancelRef.current = true
        flushPendingProgress()
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel()
          renderTaskRef.current = null
        }
        pdfDocRef.current = null
        if (activeLoadingTask) {
          void activeLoadingTask.destroy().catch(() => undefined)
          activeLoadingTask = null
        }
      }
    }, [blob, flushPendingProgress])

    // Render active page with devicePixelRatio scaling and guaranteed cleanup
    useEffect(() => {
      const doc = pdfDocRef.current
      const canvas = canvasRef.current
      if (!doc || !canvas || loading || totalPages === 0) return

      let cancelled = false
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel()
        renderTaskRef.current = null
      }

      const renderPage = async () => {
        setRendering(true)
        let page: PDFPageProxy | null = null
        try {
          page = await doc.getPage(pageNumber)
          if (cancelled) return

          const dpr = Math.min(window.devicePixelRatio || 1, 3)
          const cssViewport = page.getViewport({ scale: zoom })
          const renderViewport = page.getViewport({ scale: zoom * dpr })

          canvas.width = Math.floor(renderViewport.width)
          canvas.height = Math.floor(renderViewport.height)
          canvas.style.width = `${Math.floor(cssViewport.width)}px`
          canvas.style.height = `${Math.floor(cssViewport.height)}px`

          const ctx = canvas.getContext('2d')
          if (!ctx) {
            throw new Error('Could not acquire 2D canvas context.')
          }

          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, canvas.width, canvas.height)

          const task = page.render({
            canvas,
            canvasContext: ctx,
            viewport: renderViewport,
          })
          renderTaskRef.current = task
          await task.promise
          if (!cancelled) {
            renderTaskRef.current = null
            setRendering(false)
          }
        } catch (err: unknown) {
          if (
            err instanceof Error &&
            err.name === 'RenderingCancelledException'
          ) {
            return
          }
          if (!cancelled) {
            setRendering(false)
            setError(
              err instanceof Error
                ? err.message
                : 'Failed to render PDF page.',
            )
          }
        } finally {
          page?.cleanup()
        }
      }

      void renderPage()

      return () => {
        cancelled = true
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel()
          renderTaskRef.current = null
        }
      }
    }, [loading, pageNumber, totalPages, zoom])

    // Report and persist reading progress whenever page changes
    useEffect(() => {
      if (totalPages <= 0 || loading) return
      const fraction = Math.min(1, Math.max(0, pageNumber / totalPages))
      const label = `Page ${pageNumber} / ${totalPages}`
      onProgressChangeRef.current(fraction, label, pageNumber)
      scheduleProgressSave({
        bookId: book.id,
        format: book.format,
        page: pageNumber,
        totalPages,
        fraction,
        updatedAt: Date.now(),
      })
    }, [
      book.format,
      book.id,
      loading,
      pageNumber,
      scheduleProgressSave,
      totalPages,
    ])

    useEffect(() => {
      const handleKeydown = (event: KeyboardEvent) => {
        if (isTypingTarget(event.target)) return
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          goToPage(pageNumber - 1, true)
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          goToPage(pageNumber + 1, true)
        } else if ((event.ctrlKey || event.metaKey) && event.key === '=') {
          event.preventDefault()
          setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))
        } else if ((event.ctrlKey || event.metaKey) && event.key === '-') {
          event.preventDefault()
          setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))
        } else if ((event.ctrlKey || event.metaKey) && event.key === '0') {
          event.preventDefault()
          setZoom(1.0)
        }
      }
      window.addEventListener('keydown', handleKeydown)
      return () => window.removeEventListener('keydown', handleKeydown)
    }, [goToPage, pageNumber])

    const handlePageJumpSubmit = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const parsed = Number.parseInt(pageInput, 10)
      if (Number.isFinite(parsed)) {
        goToPage(parsed, true)
      } else {
        setPageInput(String(pageNumber))
      }
    }

    const isComfortMode = pdfTheme !== 'original'

    return (
      <div
        className="relative h-full w-full overflow-hidden bg-forest-bg transition-colors duration-200"
        style={backgroundColor ? { backgroundColor } : undefined}
      >
        <div
          className="absolute inset-0 h-full w-full overflow-auto px-3 sm:px-6"
          style={{
            paddingTop: 'calc(0.75rem + env(safe-area-inset-top, 0px))',
            paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))',
          }}
          onPointerDown={(ev) => {
            if (ev.button !== 0) {
              pointerStartRef.current = null
              return
            }
            pointerStartRef.current = {
              x: ev.clientX,
              y: ev.clientY,
              pointerId: ev.pointerId,
              hadSelection: hasNonCollapsedSelection(),
            }
          }}
          onPointerUp={(ev) => {
            const start = pointerStartRef.current
            pointerStartRef.current = null
            if (!start || start.pointerId !== ev.pointerId) return
            if (ev.defaultPrevented || !onToggleChrome) return
            if (ev.pointerType === 'mouse' && ev.detail >= 2) return
            const distance = Math.hypot(
              ev.clientX - start.x,
              ev.clientY - start.y,
            )
            if (distance > TAP_MAX_MOVEMENT_PX) return
            if (start.hadSelection || hasNonCollapsedSelection()) return
            if (isInteractivePdfTarget(ev.target)) return
            onToggleChrome()
          }}
          onPointerCancel={() => {
            pointerStartRef.current = null
          }}
        >
          {loading && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-forest-muted">
              <Loader2 className="h-6 w-6 animate-spin text-forest-accent" />
              <p className="text-sm">Loading PDF…</p>
            </div>
          )}

          {error && (
            <div className="flex h-full items-center justify-center p-6">
              <div className="max-w-md rounded-xl border border-red-500/30 bg-forest-surface p-6 text-center">
                <h2 className="text-base font-semibold text-forest-text">
                  Could not render PDF
                </h2>
                <p className="mt-2 text-sm text-forest-muted">{error}</p>
              </div>
            </div>
          )}

          {!loading && !error && (
            <div className="mx-auto flex min-h-full w-fit items-start justify-center">
              <div className="relative rounded-md bg-white shadow-2xl ring-1 ring-forest-border/60">
                <canvas
                  ref={canvasRef}
                  className="block rounded-md transition-[filter] duration-200"
                  style={{ filter: PDF_CANVAS_FILTERS[pdfTheme] }}
                />
                {rendering && (
                  <div className="pointer-events-none absolute right-2 top-2 rounded-full bg-forest-surface/75 p-1.5 text-forest-accent">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  </div>
                )}
              </div>
            </div>
          )}

          {searchOpen && (
            <InBookSearchDrawer
              searching={searching}
              progress={searchProgress}
              results={searchResults}
              hasSearched={hasSearched}
              initialQuery={initialTarget?.query ?? ''}
              onSearch={(q) => void runPdfSearch(q)}
              onCancel={cancelPdfSearch}
              onSelect={(res) => {
                if (res.page !== undefined) {
                  goToPage(res.page)
                }
              }}
              onClose={onCloseSearch}
            />
          )}
        </div>

        <footer
          aria-hidden={!chromeVisible}
          onMouseEnter={() => {
            if (chromeVisible) onFooterHoverChange?.(true)
          }}
          onMouseLeave={() => onFooterHoverChange?.(false)}
          onFocusCapture={() => {
            if (chromeVisible) onFooterFocusChange?.(true)
          }}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              onFooterFocusChange?.(false)
            }
          }}
          className={`absolute inset-x-0 bottom-0 z-10 flex min-h-[calc(60px+env(safe-area-inset-bottom))] flex-wrap items-center justify-between gap-2 border-t border-forest-border/80 bg-forest-bg/85 px-3 pb-[calc(0.375rem+env(safe-area-inset-bottom))] pt-1.5 text-xs text-forest-muted backdrop-blur-md transition-all duration-200 sm:h-[calc(60px+env(safe-area-inset-bottom))] sm:px-4 sm:pb-[env(safe-area-inset-bottom)] sm:pt-0 ${
            chromeVisible
              ? 'translate-y-0 opacity-100'
              : 'pointer-events-none translate-y-full opacity-0'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => goToPage(pageNumber - 1, true)}
              disabled={loading || Boolean(error) || pageNumber <= 1}
              aria-label="Previous page"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-forest-border bg-forest-surface px-2.5 py-1.5 font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>

            <form
              onSubmit={handlePageJumpSubmit}
              className="flex items-center gap-1.5"
            >
              <input
                type="number"
                min={1}
                max={Math.max(1, totalPages)}
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={() => {
                  const parsed = Number.parseInt(pageInput, 10)
                  if (Number.isFinite(parsed)) {
                    goToPage(parsed)
                  } else {
                    setPageInput(String(pageNumber))
                  }
                }}
                aria-label="Current page number"
                className="w-14 rounded-md border border-forest-border bg-forest-surface px-2 py-1 text-center tabular-nums text-forest-text outline-none focus:border-forest-accent"
              />
              <span className="tabular-nums text-forest-muted">
                / {totalPages || '—'}
              </span>
            </form>

            <button
              type="button"
              onClick={() => goToPage(pageNumber + 1, true)}
              disabled={
                loading ||
                Boolean(error) ||
                totalPages === 0 ||
                pageNumber >= totalPages
              }
              aria-label="Next page"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-forest-border bg-forest-surface px-2.5 py-1.5 font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={loading || Boolean(error)}
              onClick={() => onAddPageNote(pageNumber)}
              title="Add a note for this page"
              className="inline-flex items-center gap-1 rounded-md border border-forest-border bg-forest-surface px-2.5 py-1.5 font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated disabled:opacity-40"
            >
              <StickyNote className="h-3.5 w-3.5 text-status-warn" />
              <span className="hidden sm:inline">Add note</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onPdfThemeChange(
                  isComfortMode ? 'original' : lastComfortThemeRef.current,
                )
              }
              aria-pressed={!isComfortMode}
              title={
                isComfortMode
                  ? 'Switch to unaltered original PDF colors for photos and diagrams'
                  : 'Re-apply comfort PDF display theme'
              }
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium transition-colors ${
                isComfortMode
                  ? 'border-forest-accent/40 bg-forest-accent/15 text-forest-text hover:bg-forest-accent/25'
                  : 'border-forest-border bg-forest-surface text-forest-muted hover:border-forest-border hover:bg-forest-elevated'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isComfortMode ? 'Original colors' : 'Comfort mode'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                setZoom((z) =>
                  Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))),
                )
              }
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom out"
              className="rounded-md border border-forest-border bg-forest-surface p-1.5 text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[3rem] text-center tabular-nums text-forest-muted">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setZoom((z) =>
                  Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))),
                )
              }
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in"
              className="rounded-md border border-forest-border bg-forest-surface p-1.5 text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1.0)}
              aria-label="Reset zoom"
              title="Reset zoom (100%)"
              className="rounded-md border border-forest-border bg-forest-surface p-1.5 text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </footer>
      </div>
    )
  },
)
