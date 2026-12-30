import {
  ChevronLeft,
  ChevronRight,
  List,
  Loader2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  sanitizeBookDocumentMarkup,
  sanitizeText,
} from '../security/sanitizer'
import { saveProgress } from '../storage/db'
import type {
  BookRecord,
  ReaderPreferences,
  ReadingProgress,
  TocItem,
} from '../types/book'
import type {
  FoliateLoadDetail,
  FoliateRelocateDetail,
  FoliateTocItem,
  FoliateTransformDataDetail,
  FoliateTransformLoadDetail,
  FoliateViewElement,
} from 'foliate-js/view.js'
import {
  buildReaderCss,
  isDarkReaderTheme,
  READER_THEME_PALETTES,
} from './readerStyles'
import { applyVisualSafeDarkMode } from './visualSafeDark'

const MARKUP_MIME_TYPES = new Set([
  'application/xhtml+xml',
  'text/html',
  'image/svg+xml',
])

const textDecoder = new TextDecoder()

function normalizeToc(items: FoliateTocItem[] | null | undefined): TocItem[] {
  if (!items || items.length === 0) return []
  return items.map((item) => ({
    label: sanitizeText(item.label) || 'Untitled section',
    href: item.href ?? '',
    subitems: item.subitems ? normalizeToc(item.subitems) : null,
  }))
}

function stripResidualScripts(doc: Document): void {
  for (const el of Array.from(
    doc.querySelectorAll('script, iframe, object, embed, applet, base'),
  )) {
    el.remove()
  }
  for (const el of Array.from(doc.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.toLowerCase().startsWith('on')) {
        el.removeAttribute(attr.name)
      }
    }
  }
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

interface EpubReaderProps {
  book: BookRecord
  blob: Blob
  preferences: ReaderPreferences
  initialProgress?: ReadingProgress
  onProgressChange: (fraction: number, label: string) => void
}

interface AttachedDocEntry {
  doc: Document
  handler: (event: KeyboardEvent) => void
  cleanupVisuals: () => void
}

function TocList({
  items,
  activeHref,
  depth = 0,
  onSelect,
}: {
  items: TocItem[]
  activeHref: string | null
  depth?: number
  onSelect: (href: string) => void
}) {
  return (
    <ul className="space-y-0.5">
      {items.map((item, idx) => {
        const isActive = Boolean(activeHref && item.href === activeHref)
        const key = `${depth}-${idx}-${item.href || item.label}`
        return (
          <li key={key}>
            <button
              type="button"
              disabled={!item.href}
              onClick={() => {
                if (item.href) onSelect(item.href)
              }}
              style={{ paddingLeft: `${12 + depth * 14}px` }}
              className={`w-full rounded-md py-1.5 pr-3 text-left text-sm transition-colors ${
                isActive
                  ? 'bg-sky-500/15 font-medium text-sky-300'
                  : item.href
                    ? 'text-slate-300 hover:bg-slate-800 hover:text-slate-100'
                    : 'cursor-default text-slate-500'
              }`}
            >
              <span className="line-clamp-2">{item.label}</span>
            </button>
            {item.subitems && item.subitems.length > 0 && (
              <TocList
                items={item.subitems}
                activeHref={activeHref}
                depth={depth + 1}
                onSelect={onSelect}
              />
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function EpubReader({
  book,
  blob,
  preferences,
  initialProgress,
  onProgressChange,
}: EpubReaderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<FoliateViewElement | null>(null)
  const docEntriesRef = useRef<AttachedDocEntry[]>([])
  const pendingProgressRef = useRef<ReadingProgress | null>(null)
  const saveTimerRef = useRef<number | null>(null)
  const onProgressChangeRef = useRef(onProgressChange)
  const initialCfiRef = useRef(initialProgress?.cfi)
  const lastCfiRef = useRef<string | undefined>(initialProgress?.cfi)
  const preferencesRef = useRef(preferences)
  const prevFlowRef = useRef(preferences.flow)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toc, setToc] = useState<TocItem[]>([])
  const [tocOpen, setTocOpen] = useState(false)
  const [activeHref, setActiveHref] = useState<string | null>(null)
  const [fraction, setFraction] = useState(initialProgress?.fraction ?? 0)
  const [locationLabel, setLocationLabel] = useState('')

  useEffect(() => {
    onProgressChangeRef.current = onProgressChange
  }, [onProgressChange])

  useEffect(() => {
    preferencesRef.current = preferences
  }, [preferences])

  const pruneDetachedDocs = useCallback(() => {
    const kept: AttachedDocEntry[] = []
    for (const entry of docEntriesRef.current) {
      if (!entry.doc.defaultView || !entry.doc.isConnected) {
        entry.doc.removeEventListener('keydown', entry.handler)
        entry.cleanupVisuals()
      } else {
        kept.push(entry)
      }
    }
    docEntriesRef.current = kept
  }, [])

  const flushPendingProgress = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    const pending = pendingProgressRef.current
    if (pending) {
      pendingProgressRef.current = null
      void saveProgress(pending).catch((err: unknown) => {
        console.warn('Failed to persist reading progress:', err)
      })
    }
  }, [])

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
          console.warn('Failed to persist reading progress:', err)
        })
      }
    }, 350)
  }, [])

  const goPrev = useCallback(() => {
    void viewRef.current?.goLeft().catch(() => undefined)
  }, [])

  const goNext = useCallback(() => {
    void viewRef.current?.goRight().catch(() => undefined)
  }, [])

  const handleSelectToc = useCallback((href: string) => {
    setTocOpen(false)
    void viewRef.current?.goTo(href).catch((err: unknown) => {
      console.warn('Failed to jump to TOC item:', err)
    })
  }, [])

  // Mount foliate-view once per book/blob
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let cancelled = false
    let mountedView: FoliateViewElement | null = null

    const handleKeydown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        void mountedView?.goLeft().catch(() => undefined)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        void mountedView?.goRight().catch(() => undefined)
      } else if (event.key === 'Escape') {
        setTocOpen(false)
      }
    }

    const handleRelocate = (event: Event) => {
      const detail = (event as CustomEvent<FoliateRelocateDetail>).detail
      if (!detail) return
      if (detail.cfi) {
        lastCfiRef.current = detail.cfi
      }
      const nextFraction = Math.min(1, Math.max(0, detail.fraction ?? 0))
      const label = detail.pageItem?.label
        ? `Page ${sanitizeText(detail.pageItem.label)}`
        : detail.location?.current !== undefined &&
            detail.location?.total !== undefined
          ? `Loc ${detail.location.current} / ${detail.location.total}`
          : `${Math.round(nextFraction * 100)}%`

      setFraction(nextFraction)
      setLocationLabel(label)
      setActiveHref(detail.tocItem?.href ?? null)
      onProgressChangeRef.current(nextFraction, label)

      scheduleProgressSave({
        bookId: book.id,
        format: book.format,
        cfi: detail.cfi,
        location: detail.location?.current,
        fraction: nextFraction,
        updatedAt: Date.now(),
      })
    }

    const handleSectionLoad = (event: Event) => {
      const detail = (event as CustomEvent<FoliateLoadDetail>).detail
      if (!detail?.doc) return
      pruneDetachedDocs()
      stripResidualScripts(detail.doc)
      const currentPrefs = preferencesRef.current
      const enableVisualSafe =
        isDarkReaderTheme(currentPrefs.theme) && currentPrefs.visualSafeDark
      const cleanupVisuals = applyVisualSafeDarkMode(
        detail.doc,
        enableVisualSafe,
      )
      detail.doc.addEventListener('keydown', handleKeydown)
      docEntriesRef.current.push({
        doc: detail.doc,
        handler: handleKeydown,
        cleanupVisuals,
      })
    }

    const handleTransformLoad = (event: Event) => {
      const detail = (event as CustomEvent<FoliateTransformLoadDetail>).detail
      if (!detail) return
      if (detail.isScript) {
        detail.allow = false
      }
    }

    const handleTransformData = (event: Event) => {
      const detail = (event as CustomEvent<FoliateTransformDataDetail>).detail
      if (!detail) return
      const mimeType = detail.type?.split(';')[0]?.trim().toLowerCase() ?? ''
      if (!MARKUP_MIME_TYPES.has(mimeType)) return

      detail.data = Promise.resolve(detail.data)
        .then(async (payload) => {
          let text: string
          if (typeof payload === 'string') {
            text = payload
          } else if (payload instanceof Blob) {
            text = await payload.text()
          } else {
            text = textDecoder.decode(new Uint8Array(payload))
          }
          return sanitizeBookDocumentMarkup(text, mimeType)
        })
        .catch((err: unknown) => {
          console.warn(`Failed to sanitize resource ${detail.name}:`, err)
          return ''
        })
    }

    const mount = async () => {
      setLoading(true)
      setError(null)
      try {
        await import('foliate-js/view.js')
        if (cancelled) return

        const view = document.createElement('foliate-view') as FoliateViewElement
        view.style.width = '100%'
        view.style.height = '100%'
        view.style.display = 'block'

        container.replaceChildren(view)
        mountedView = view
        viewRef.current = view

        const file = new File([blob], book.fileName, { type: book.mimeType })
        await view.open(file)
        if (cancelled) {
          view.close()
          view.book?.destroy?.()
          view.remove()
          return
        }

        const target = view.book?.transformTarget
        target?.addEventListener('load', handleTransformLoad)
        target?.addEventListener('data', handleTransformData)

        view.addEventListener('load', handleSectionLoad)
        view.addEventListener('relocate', handleRelocate)

        const initialPrefs = preferencesRef.current
        prevFlowRef.current = initialPrefs.flow
        view.renderer?.setAttribute('flow', initialPrefs.flow)
        view.renderer?.setAttribute('gap', '5%')
        view.renderer?.setAttribute('max-inline-size', `${initialPrefs.maxWidth}px`)
        view.renderer?.setStyles?.(buildReaderCss(initialPrefs))

        setToc(normalizeToc(view.book?.toc))

        const savedCfi = initialCfiRef.current
        if (savedCfi) {
          try {
            await view.init({ lastLocation: savedCfi, showTextStart: false })
          } catch {
            await view.init({ showTextStart: true })
          }
        } else {
          await view.init({ showTextStart: true })
        }

        if (!cancelled) {
          setLoading(false)
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : 'Unable to open this book file.'
          setError(message)
          setLoading(false)
        }
      }
    }

    window.addEventListener('keydown', handleKeydown)
    void mount()

    return () => {
      cancelled = true
      window.removeEventListener('keydown', handleKeydown)
      flushPendingProgress()

      for (const entry of docEntriesRef.current) {
        entry.doc.removeEventListener('keydown', entry.handler)
        entry.cleanupVisuals()
      }
      docEntriesRef.current = []

      if (mountedView) {
        const target = mountedView.book?.transformTarget
        target?.removeEventListener('load', handleTransformLoad)
        target?.removeEventListener('data', handleTransformData)
        mountedView.removeEventListener('load', handleSectionLoad)
        mountedView.removeEventListener('relocate', handleRelocate)
        try {
          mountedView.close()
        } catch {
          // Ignore teardown errors if view failed mid-open.
        }
        try {
          mountedView.book?.destroy?.()
        } catch {
          // Ignore book cleanup errors.
        }
        mountedView.remove()
      }
      if (viewRef.current === mountedView) {
        viewRef.current = null
      }
    }
  }, [
    blob,
    book.fileName,
    book.format,
    book.id,
    book.mimeType,
    flushPendingProgress,
    pruneDetachedDocs,
    scheduleProgressSave,
  ])

  // Apply ReaderPreferences reactively without tearing down the book
  useEffect(() => {
    const view = viewRef.current
    if (!view || loading || error) return
    const renderer = view.renderer
    if (!renderer) return

    const flowChanged = prevFlowRef.current !== preferences.flow
    prevFlowRef.current = preferences.flow
    const savedCfi = lastCfiRef.current

    renderer.setAttribute('flow', preferences.flow)
    renderer.setAttribute('max-inline-size', `${preferences.maxWidth}px`)
    renderer.setStyles?.(buildReaderCss(preferences))

    const enableVisualSafe =
      isDarkReaderTheme(preferences.theme) && preferences.visualSafeDark
    pruneDetachedDocs()
    const tempCleanups: Array<() => void> = []
    const contents = renderer.getContents?.() ?? []
    for (const item of contents) {
      if (item.doc && item.doc.isConnected) {
        tempCleanups.push(applyVisualSafeDarkMode(item.doc, enableVisualSafe))
      }
    }

    if (flowChanged && savedCfi) {
      void view.goTo(savedCfi).catch(() => undefined)
    }

    return () => {
      for (const cleanup of tempCleanups) {
        cleanup()
      }
    }
  }, [error, loading, preferences, pruneDetachedDocs])

  const palette = READER_THEME_PALETTES[preferences.theme]

  return (
    <div
      className="relative flex h-full w-full flex-col overflow-hidden transition-colors duration-200"
      style={{ backgroundColor: palette.pageBg }}
    >
      <div className="relative flex-1 overflow-hidden">
        <div
          ref={containerRef}
          className="h-full w-full"
          aria-label={book.title}
        />

        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0f172a]/90 text-slate-300">
            <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
            <p className="text-sm">Opening book…</p>
          </div>
        )}

        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0f172a] p-6">
            <div className="max-w-md rounded-xl border border-red-500/30 bg-slate-900 p-6 text-center">
              <h2 className="text-base font-semibold text-slate-100">
                Could not render book
              </h2>
              <p className="mt-2 text-sm text-slate-400">{error}</p>
            </div>
          </div>
        )}

        {tocOpen && (
          <div className="absolute inset-0 z-20 flex">
            <div
              className="flex h-full w-80 max-w-[85vw] flex-col border-r border-slate-800 bg-slate-950/95 shadow-2xl backdrop-blur"
              role="dialog"
              aria-label="Table of contents"
            >
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-100">
                  Contents
                </h2>
                <button
                  type="button"
                  onClick={() => setTocOpen(false)}
                  aria-label="Close table of contents"
                  className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-2">
                {toc.length > 0 ? (
                  <TocList
                    items={toc}
                    activeHref={activeHref}
                    onSelect={handleSelectToc}
                  />
                ) : (
                  <p className="px-3 py-6 text-center text-sm text-slate-500">
                    No table of contents available.
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss contents backdrop"
              onClick={() => setTocOpen(false)}
              className="flex-1 cursor-default bg-black/50"
            />
          </div>
        )}
      </div>

      <footer className="flex items-center justify-between border-t border-slate-800 bg-slate-950/90 px-4 py-2 text-xs text-slate-300">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTocOpen((open) => !open)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800"
          >
            <List className="h-3.5 w-3.5" />
            Contents
          </button>
          <span className="hidden text-slate-400 sm:inline">
            {locationLabel || `${Math.round(fraction * 100)}%`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrev}
            disabled={loading || Boolean(error)}
            aria-label="Previous page"
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <span className="min-w-[3.5rem] text-center tabular-nums text-slate-400">
            {Math.round(fraction * 100)}%
          </span>
          <button
            type="button"
            onClick={goNext}
            disabled={loading || Boolean(error)}
            aria-label="Next page"
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </footer>
    </div>
  )
}
