import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copy,
  List,
  Loader2,
  StickyNote,
  X,
} from 'lucide-react'
import { Overlayer } from 'foliate-js/overlayer.js'
import type {
  FoliateAnnotation,
  FoliateDrawAnnotationDetail,
  FoliateLinkDetail,
  FoliateLoadDetail,
  FoliateRelocateDetail,
  FoliateShowAnnotationDetail,
  FoliateTocItem,
  FoliateTransformDataDetail,
  FoliateTransformLoadDetail,
  FoliateViewElement,
} from 'foliate-js/view.js'
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react'
import {
  sanitizeBookDocumentMarkup,
  sanitizeHtml,
  sanitizeText,
} from '../security/sanitizer'
import { saveProgress } from '../storage/db'
import { useAppTheme } from '../theme/appThemes'
import type {
  AnnotationRecord,
  BookRecord,
  HighlightColor,
  PendingJumpTarget,
  ReaderPreferences,
  ReadingProgress,
  TocItem,
} from '../types/book'
import { FootnotePopover, type FootnotePopoverData } from './FootnotePopover'
import { HIGHLIGHT_COLOR_HEX } from './markdownExport'
import { ImageLightbox, type LightboxVisual } from './ImageLightbox'
import {
  InBookSearchDrawer,
  type InBookSearchResult,
} from './InBookSearchDrawer'
import {
  buildReaderCss,
  isDarkReaderTheme,
  resolveEffectiveReaderTheme,
  resolveReaderPalette,
} from './readerStyles'
import {
  applyVisualSafeDarkMode,
  enforceThemeContrast,
  TRANSPARENT_VISUAL_CLASS,
} from './visualSafeDark'

const EPUB_OPS_NS = 'http://www.idpf.org/2007/ops'
const MARKUP_MIME_TYPES = new Set([
  'application/xhtml+xml',
  'text/html',
  'image/svg+xml',
])
const MIN_LIGHTBOX_IMG_SIZE = 48
const MIN_LIGHTBOX_SVG_SIZE = 64
const HIGHLIGHT_COLORS: HighlightColor[] = ['amber', 'emerald', 'sky', 'rose']

const textDecoder = new TextDecoder()

export interface EpubReaderHandle {
  getCurrentLocation: () => { cfi?: string; chapterTitle?: string }
  goToTarget: (target: { cfi?: string; href?: string }) => Promise<void>
  syncAnnotationRemoved: (cfi: string) => void
  syncAnnotationAdded: (annotation: AnnotationRecord) => void
  toggleToc: () => void
}

interface EpubReaderProps {
  book: BookRecord
  blob: Blob
  preferences: ReaderPreferences
  annotations: AnnotationRecord[]
  searchOpen: boolean
  chromeVisible?: boolean
  onToggleChrome?: () => void
  onToggleFullscreen?: () => void
  onPageTurn?: () => void
  onFooterHoverChange?: (hovered: boolean) => void
  onFooterFocusChange?: (focused: boolean) => void
  onOverlayChange?: (open: boolean) => void
  initialProgress?: ReadingProgress
  initialTarget?: PendingJumpTarget | null
  onProgressChange: (fraction: number, label: string) => void
  onCreateHighlight: (payload: {
    cfi: string
    quote: string
    color: HighlightColor
    chapterTitle?: string
    openNoteEditor: boolean
  }) => Promise<AnnotationRecord | undefined>
  onOpenAnnotation: (annotationId: string) => void
  onDefineSelection?: (payload: {
    word: string
    contextSentence?: string
    cfi: string
  }) => void
  onCloseSearch: () => void
}

interface AttachedDocEntry {
  doc: Document
  index: number
  keydownHandler: (event: KeyboardEvent) => void
  mouseupHandler: () => void
  selectionHandler: () => void
  pointerdownHandler: (event: PointerEvent) => void
  pointerupHandler: (event: PointerEvent) => void
  pointercancelHandler: () => void
  imageCleanups: Array<() => void>
  cleanupVisuals: () => void
}

const TAP_MAX_MOVEMENT_PX = 6

function hasNonCollapsedSelection(win: Window | null | undefined): boolean {
  const sel = win?.getSelection()
  return Boolean(sel && !sel.isCollapsed && sel.toString().trim().length > 0)
}

function isInteractiveClickTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== 'function') return false
  const el = target as Element
  if (
    el.closest(
      'a, button, input, textarea, select, label, summary, [role="button"], [role="dialog"], [role="toolbar"], img, svg, [role="doc-noteref"]',
    )
  ) {
    return true
  }
  const typed = el.closest('[*|type]')
  const epubTypes = typed?.getAttributeNS(EPUB_OPS_NS, 'type')?.split(/\s+/) ?? []
  return epubTypes.includes('noteref')
}

interface SelectionToolbarState {
  x: number
  y: number
  quote: string
  contextSentence?: string
  cfi: string
  sectionIndex: number
}

function extractContextSentence(range: Range, selectedWord: string): string | undefined {
  const container =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement
  const raw = container?.textContent?.replace(/\s+/g, ' ').trim()
  if (!raw || raw.length <= selectedWord.length) return undefined
  const idx = raw.toLowerCase().indexOf(selectedWord.toLowerCase())
  if (idx === -1) return sanitizeText(raw.slice(0, 220))
  const start = Math.max(0, idx - 90)
  const end = Math.min(raw.length, idx + selectedWord.length + 90)
  const slice = raw.slice(start, end).trim()
  const prefix = start > 0 ? '…' : ''
  const suffix = end < raw.length ? '…' : ''
  return sanitizeText(`${prefix}${slice}${suffix}`)
}

function isDefinableSelection(text: string): boolean {
  const cleaned = text.trim()
  if (!cleaned || cleaned.length > 48) return false
  const words = cleaned.split(/\s+/).filter(Boolean)
  return words.length >= 1 && words.length <= 4
}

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
  if (!target || typeof (target as HTMLElement).tagName !== 'string') {
    return false
  }
  const el = target as HTMLElement
  const tag = el.tagName.toLowerCase()
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    el.isContentEditable
  )
}

function getFootnoteKind(el: Element | null): FootnotePopoverData['kind'] {
  const types = new Set(
    el?.getAttributeNS(EPUB_OPS_NS, 'type')?.split(/\s+/) ?? [],
  )
  const roles = new Set(el?.getAttribute('role')?.split(/\s+/) ?? [])
  if (roles.has('doc-endnote') || types.has('endnote') || types.has('rearnote')) {
    return 'endnote'
  }
  if (roles.has('doc-footnote') || types.has('footnote')) {
    return 'footnote'
  }
  if (roles.has('doc-biblioentry') || types.has('biblioentry')) {
    return 'reference'
  }
  return 'note'
}

function isFootnoteAnchor(a: HTMLAnchorElement): boolean {
  const types = new Set(
    a.getAttributeNS(EPUB_OPS_NS, 'type')?.split(/\s+/) ?? [],
  )
  const roles = new Set(a.getAttribute('role')?.split(/\s+/) ?? [])
  if (types.has('backlink') || roles.has('doc-backlink')) return false
  if (
    types.has('noteref') ||
    types.has('biblioref') ||
    types.has('glossref') ||
    roles.has('doc-noteref') ||
    roles.has('doc-biblioref') ||
    roles.has('doc-glossref')
  ) {
    return true
  }
  if (a.querySelector('sup') || a.closest('sup')) {
    return true
  }
  const win = a.ownerDocument.defaultView
  const verticalAlign = win?.getComputedStyle(a).verticalAlign ?? ''
  return verticalAlign === 'super' || verticalAlign === 'text-top'
}

function extractFootnoteBlockHtml(
  doc: Document,
  anchorNode: Element | Range | number | null,
): { html: string; kind: FootnotePopoverData['kind'] } | null {
  if (!anchorNode || typeof anchorNode === 'number') return null
  const el =
    anchorNode instanceof Element
      ? anchorNode
      : anchorNode.startContainer instanceof Element
        ? anchorNode.startContainer
        : anchorNode.startContainer.parentElement
  if (!el) return null

  const inlineTags = new Set(['A', 'SPAN', 'SUP', 'SUB', 'EM', 'STRONG', 'I', 'B', 'SMALL'])
  let block: Element = el
  while (inlineTags.has(block.tagName.toUpperCase()) && block.parentElement && block.parentElement !== doc.body) {
    block = block.parentElement
  }

  const rawHtml =
    block === doc.body
      ? el.nextElementSibling?.outerHTML ?? el.outerHTML
      : block.matches('aside, li')
        ? block.innerHTML
        : block.outerHTML
  const sanitized = sanitizeHtml(rawHtml)
  if (!sanitized.trim()) return null
  return { html: sanitized, kind: getFootnoteKind(block) }
}

function getViewportRectForRange(
  doc: Document,
  range: Range,
): { x: number; y: number } | null {
  const rect = range.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return null
  const frameEl = doc.defaultView?.frameElement
  const frameRect = frameEl?.getBoundingClientRect()
  const offsetX = frameRect?.left ?? 0
  const offsetY = frameRect?.top ?? 0
  const x = Math.min(
    window.innerWidth - 150,
    Math.max(150, offsetX + rect.left + rect.width / 2),
  )
  const preferredTop = offsetY + rect.top - 52
  const y = preferredTop > 64 ? preferredTop : Math.min(window.innerHeight - 96, offsetY + rect.bottom + 12)
  return { x, y }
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
                  ? 'bg-forest-accent/15 font-medium text-forest-accent-hover'
                  : item.href
                    ? 'text-forest-muted hover:bg-forest-elevated hover:text-forest-text'
                    : 'cursor-default text-forest-dim'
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

export const EpubReader = forwardRef<EpubReaderHandle, EpubReaderProps>(
  function EpubReader(
    {
      book,
      blob,
      preferences,
      annotations,
      searchOpen,
      chromeVisible = true,
      onToggleChrome,
      onToggleFullscreen,
      onPageTurn,
      onFooterHoverChange,
      onFooterFocusChange,
      onOverlayChange,
      initialProgress,
      initialTarget,
      onProgressChange,
      onCreateHighlight,
      onOpenAnnotation,
      onDefineSelection,
      onCloseSearch,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null)
    const viewRef = useRef<FoliateViewElement | null>(null)
    const docEntriesRef = useRef<AttachedDocEntry[]>([])
    const pendingProgressRef = useRef<ReadingProgress | null>(null)
    const saveTimerRef = useRef<number | null>(null)
    const selectionTimerRef = useRef<number | null>(null)
    const onProgressChangeRef = useRef(onProgressChange)
    const onOpenAnnotationRef = useRef(onOpenAnnotation)
    const onToggleChromeRef = useRef(onToggleChrome)
    const onToggleFullscreenRef = useRef(onToggleFullscreen)
    const onPageTurnRef = useRef(onPageTurn)
    const annotationsRef = useRef<AnnotationRecord[]>(annotations)
    const initialCfiRef = useRef(initialTarget?.cfi ?? initialProgress?.cfi)
    const initialHrefRef = useRef(initialTarget?.href)
    const lastCfiRef = useRef<string | undefined>(initialProgress?.cfi)
    const lastChapterRef = useRef<string | undefined>(undefined)
    const preferencesRef = useRef(preferences)
    const prevFlowRef = useRef(preferences.flow)
    const searchGenRef = useRef(0)
    const initialRelocateDoneRef = useRef(false)
    const programmaticJumpUntilRef = useRef(0)
    const outerPointerStartRef = useRef<{
      x: number
      y: number
      pointerId: number
      hadSelection: boolean
    } | null>(null)

    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [toc, setToc] = useState<TocItem[]>([])
    const [tocOpen, setTocOpen] = useState(false)
    const [activeHref, setActiveHref] = useState<string | null>(null)
    const [fraction, setFraction] = useState(initialProgress?.fraction ?? 0)
    const [locationLabel, setLocationLabel] = useState('')
    const [footnote, setFootnote] = useState<FootnotePopoverData | null>(null)
    const [lightbox, setLightbox] = useState<LightboxVisual | null>(null)
    const [selectionBar, setSelectionBar] =
      useState<SelectionToolbarState | null>(null)

    const [searching, setSearching] = useState(false)
    const [searchProgress, setSearchProgress] = useState(0)
    const [searchResults, setSearchResults] = useState<InBookSearchResult[]>([])
    const [hasSearched, setHasSearched] = useState(false)

    useEffect(() => {
      onProgressChangeRef.current = onProgressChange
    }, [onProgressChange])

    useEffect(() => {
      onOpenAnnotationRef.current = onOpenAnnotation
    }, [onOpenAnnotation])

    useEffect(() => {
      onToggleChromeRef.current = onToggleChrome
    }, [onToggleChrome])

    useEffect(() => {
      onToggleFullscreenRef.current = onToggleFullscreen
    }, [onToggleFullscreen])

    useEffect(() => {
      onPageTurnRef.current = onPageTurn
    }, [onPageTurn])

    useEffect(() => {
      onOverlayChange?.(
        tocOpen || Boolean(footnote) || Boolean(lightbox) || Boolean(selectionBar),
      )
    }, [footnote, lightbox, onOverlayChange, selectionBar, tocOpen])

    useEffect(() => {
      return () => {
        onOverlayChange?.(false)
      }
    }, [onOverlayChange])

    useEffect(() => {
      annotationsRef.current = annotations
    }, [annotations])

    const { themeId: appThemeId } = useAppTheme()
    const appThemeIdRef = useRef(appThemeId)

    useEffect(() => {
      appThemeIdRef.current = appThemeId
    }, [appThemeId])

    useEffect(() => {
      preferencesRef.current = preferences
    }, [preferences])

    useImperativeHandle(ref, () => ({
      getCurrentLocation() {
        return {
          cfi: lastCfiRef.current,
          chapterTitle: lastChapterRef.current,
        }
      },
      async goToTarget(target) {
        const view = viewRef.current
        if (!view) return
        programmaticJumpUntilRef.current = Date.now() + 800
        if (target.cfi) {
          await view.goTo(target.cfi).catch(() => undefined)
        } else if (target.href) {
          await view.goTo(target.href).catch(() => undefined)
        }
      },
      syncAnnotationRemoved(cfi) {
        void viewRef.current?.deleteAnnotation({ value: cfi }).catch(() => undefined)
      },
      syncAnnotationAdded(annotation) {
        if (!annotation.cfi || annotation.type !== 'highlight') return
        const payload: FoliateAnnotation = {
          value: annotation.cfi,
          color: annotation.color ?? 'amber',
          note: annotation.note,
        }
        void viewRef.current?.addAnnotation(payload).catch(() => undefined)
      },
      toggleToc() {
        setTocOpen((open) => !open)
      },
    }))

    const pruneDetachedDocs = useCallback(() => {
      const kept: AttachedDocEntry[] = []
      for (const entry of docEntriesRef.current) {
        if (!entry.doc.defaultView || !entry.doc.isConnected) {
          entry.doc.removeEventListener('keydown', entry.keydownHandler)
          entry.doc.removeEventListener('mouseup', entry.mouseupHandler)
          entry.doc.removeEventListener('selectionchange', entry.selectionHandler)
          entry.doc.removeEventListener('pointerdown', entry.pointerdownHandler)
          entry.doc.removeEventListener('pointerup', entry.pointerupHandler)
          entry.doc.removeEventListener('pointercancel', entry.pointercancelHandler)
          for (const cleanup of entry.imageCleanups) cleanup()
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
            console.warn('Failed to persist reading progress:', err)
          })
        }
      }, 350)
    }, [])

    const goPrev = useCallback(() => {
      setSelectionBar(null)
      onPageTurnRef.current?.()
      void viewRef.current?.goLeft().catch(() => undefined)
    }, [])

    const goNext = useCallback(() => {
      setSelectionBar(null)
      onPageTurnRef.current?.()
      void viewRef.current?.goRight().catch(() => undefined)
    }, [])

    const handleSelectToc = useCallback((href: string) => {
      setTocOpen(false)
      setSelectionBar(null)
      programmaticJumpUntilRef.current = Date.now() + 800
      void viewRef.current?.goTo(href).catch((err: unknown) => {
        console.warn('Failed to jump to TOC item:', err)
      })
    }, [])

    const runInBookSearch = useCallback(async (query: string) => {
      const view = viewRef.current
      if (!view) return
      const gen = searchGenRef.current + 1
      searchGenRef.current = gen
      setSearching(true)
      setHasSearched(true)
      setSearchProgress(0)
      setSearchResults([])

      try {
        let counter = 0
        for await (const yielded of view.search({ query })) {
          if (searchGenRef.current !== gen) break
          if (yielded === 'done') {
            setSearchProgress(1)
            break
          }
          if ('progress' in yielded) {
            setSearchProgress(yielded.progress)
          } else if ('subitems' in yielded) {
            const label = sanitizeText(yielded.label) || 'Section'
            const batch: InBookSearchResult[] = yielded.subitems.map((sub) => {
              counter += 1
              return {
                id: `epub-sr-${gen}-${counter}`,
                label,
                pre: sub.excerpt.pre,
                match: sub.excerpt.match,
                post: sub.excerpt.post,
                cfi: sub.cfi,
              }
            })
            if (searchGenRef.current === gen) {
              setSearchResults((prev) => [...prev, ...batch])
            }
          }
        }
      } catch (err: unknown) {
        if (searchGenRef.current === gen) {
          console.warn('In-book search error:', err)
        }
      } finally {
        if (searchGenRef.current === gen) {
          setSearching(false)
        }
      }
    }, [])

    const cancelInBookSearch = useCallback(() => {
      searchGenRef.current += 1
      setSearching(false)
    }, [])

    // Clear search highlights when closing search drawer
    useEffect(() => {
      if (!searchOpen) {
        searchGenRef.current += 1
        try {
          viewRef.current?.clearSearch()
        } catch {
          // Ignore if view unmounted.
        }
      }
    }, [searchOpen])

    // Mount foliate-view once per book/blob
    useEffect(() => {
      const container = containerRef.current
      if (!container) return

      let cancelled = false
      let mountedView: FoliateViewElement | null = null
      initialRelocateDoneRef.current = false
      programmaticJumpUntilRef.current = Date.now() + 800

      const handleKeydown = (event: KeyboardEvent) => {
        if (isTypingTarget(event.target)) return
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          setSelectionBar(null)
          onPageTurnRef.current?.()
          void mountedView?.goLeft().catch(() => undefined)
        } else if (event.key === 'ArrowRight') {
          event.preventDefault()
          setSelectionBar(null)
          onPageTurnRef.current?.()
          void mountedView?.goRight().catch(() => undefined)
        } else if (event.key === 'Escape') {
          setTocOpen(false)
          setSelectionBar(null)
        }
      }

      const handleIframeKeydown = (event: KeyboardEvent) => {
        handleKeydown(event)
        if (event.defaultPrevented || isTypingTarget(event.target)) return
        if (event.ctrlKey || event.metaKey || event.altKey) return
        const lower = event.key.toLowerCase()
        if (lower === 'h') {
          event.preventDefault()
          onToggleChromeRef.current?.()
        } else if (lower === 'f') {
          event.preventDefault()
          onToggleFullscreenRef.current?.()
        }
      }

      const handleRelocate = (event: Event) => {
        const detail = (event as CustomEvent<FoliateRelocateDetail>).detail
        if (!detail) return
        const prevCfi = lastCfiRef.current
        if (detail.cfi) {
          lastCfiRef.current = detail.cfi
        }
        if (!initialRelocateDoneRef.current) {
          initialRelocateDoneRef.current = true
        } else if (
          Date.now() > programmaticJumpUntilRef.current &&
          detail.cfi &&
          detail.cfi !== prevCfi
        ) {
          onPageTurnRef.current?.()
        }
        if (detail.tocItem?.label) {
          lastChapterRef.current = sanitizeText(detail.tocItem.label)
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

      const handleLink = (event: Event) => {
        const customEvent = event as CustomEvent<FoliateLinkDetail>
        const { a, href } = customEvent.detail ?? {}
        if (!a || !href || !mountedView?.book?.resolveHref) return
        if (!isFootnoteAnchor(a)) return

        customEvent.preventDefault()
        const resolved = mountedView.book.resolveHref(href)
        const section =
          resolved && mountedView.book.sections
            ? mountedView.book.sections[resolved.index]
            : undefined
        if (!resolved || !section || typeof section.createDocument !== 'function') {
          void mountedView.goTo(href).catch(() => undefined)
          return
        }

        const label = sanitizeText(a.textContent) || 'Note'
        void Promise.resolve(section.createDocument())
          .then((doc) => {
            const extracted = extractFootnoteBlockHtml(doc, resolved.anchor(doc))
            if (!extracted) {
              void mountedView?.goTo(href).catch(() => undefined)
              return
            }
            setFootnote({
              label,
              html: extracted.html,
              href,
              kind: extracted.kind,
            })
          })
          .catch(() => {
            void mountedView?.goTo(href).catch(() => undefined)
          })
      }

      const handleCreateOverlay = () => {
        const view = mountedView
        if (!view) return
        for (const ann of annotationsRef.current) {
          if (ann.type === 'highlight' && ann.cfi) {
            void view
              .addAnnotation({
                value: ann.cfi,
                color: ann.color ?? 'amber',
                note: ann.note,
              })
              .catch(() => undefined)
          }
        }
      }

      const handleDrawAnnotation = (event: Event) => {
        const detail = (event as CustomEvent<FoliateDrawAnnotationDetail>).detail
        if (!detail) return
        const colorKey = (detail.annotation.color ?? 'amber') as HighlightColor
        const hex = HIGHLIGHT_COLOR_HEX[colorKey] ?? HIGHLIGHT_COLOR_HEX.amber
        detail.draw(Overlayer.highlight, { color: hex })
      }

      const handleShowAnnotation = (event: Event) => {
        const detail = (event as CustomEvent<FoliateShowAnnotationDetail>).detail
        if (!detail?.value) return
        const found = annotationsRef.current.find(
          (ann) => ann.cfi === detail.value,
        )
        if (found) {
          onOpenAnnotationRef.current(found.id)
        }
      }

      const handleSectionLoad = (event: Event) => {
        const detail = (event as CustomEvent<FoliateLoadDetail>).detail
        if (!detail?.doc) return
        const { doc, index } = detail
        pruneDetachedDocs()
        stripResidualScripts(doc)

        const currentPrefs = preferencesRef.current
        const currentAppTheme = appThemeIdRef.current
        const enableVisualSafe =
          isDarkReaderTheme(
            resolveEffectiveReaderTheme(currentPrefs, currentAppTheme),
          ) && currentPrefs.visualSafeDark
        const cleanupVisuals = applyVisualSafeDarkMode(doc, enableVisualSafe)
        enforceThemeContrast(doc, currentPrefs, currentAppTheme)

        const updateSelection = () => {
          const sel = doc.defaultView?.getSelection()
          if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
            setSelectionBar(null)
            return
          }
          const rawText = sel.toString().trim()
          if (!rawText) {
            setSelectionBar(null)
            return
          }
          const range = sel.getRangeAt(0)
          const pos = getViewportRectForRange(doc, range)
          const view = mountedView
          if (!pos || !view) return
          const cfi = view.getCFI(index, range)
          const cleanQuote = sanitizeText(rawText)
          setSelectionBar({
            x: pos.x,
            y: pos.y,
            quote: cleanQuote,
            contextSentence: extractContextSentence(range, cleanQuote),
            cfi,
            sectionIndex: index,
          })
        }

        const mouseupHandler = () => {
          if (selectionTimerRef.current !== null) {
            window.clearTimeout(selectionTimerRef.current)
          }
          selectionTimerRef.current = window.setTimeout(() => {
            selectionTimerRef.current = null
            updateSelection()
          }, 40)
        }

        const selectionHandler = () => {
          const sel = doc.defaultView?.getSelection()
          if (!sel || sel.isCollapsed) {
            setSelectionBar((prev) =>
              prev?.sectionIndex === index ? null : prev,
            )
          }
        }

        const imageCleanups: Array<() => void> = []

        for (const img of Array.from(doc.querySelectorAll('img'))) {
          if (img.closest('a')) {
            const anchor = img.closest('a') as HTMLAnchorElement
            if (isFootnoteAnchor(anchor)) continue
          }
          const onClick = (ev: MouseEvent) => {
            const width = img.getBoundingClientRect().width || img.naturalWidth
            const height = img.getBoundingClientRect().height || img.naturalHeight
            if (width < MIN_LIGHTBOX_IMG_SIZE && height < MIN_LIGHTBOX_IMG_SIZE) {
              return
            }
            ev.preventDefault()
            ev.stopPropagation()
            setLightbox({
              kind: 'img',
              src: img.currentSrc || img.src,
              alt: img.alt || '',
              isTransparent: img.classList.contains(TRANSPARENT_VISUAL_CLASS),
            })
          }
          img.style.cursor = 'zoom-in'
          img.addEventListener('click', onClick)
          imageCleanups.push(() => img.removeEventListener('click', onClick))
        }

        for (const svg of Array.from(doc.querySelectorAll('svg'))) {
          if (svg.closest('svg') !== svg) continue
          const rect = svg.getBoundingClientRect()
          const attrW = Number.parseFloat(svg.getAttribute('width') ?? '')
          const attrH = Number.parseFloat(svg.getAttribute('height') ?? '')
          const w = rect.width || (Number.isFinite(attrW) ? attrW : 0)
          const h = rect.height || (Number.isFinite(attrH) ? attrH : 0)
          if (w < MIN_LIGHTBOX_SVG_SIZE && h < MIN_LIGHTBOX_SVG_SIZE) continue

          const onClick = (ev: MouseEvent) => {
            ev.preventDefault()
            ev.stopPropagation()
            const markup = new XMLSerializer().serializeToString(svg)
            const alt = svg.querySelector('title')?.textContent ?? ''
            setLightbox({
              kind: 'svg',
              markup,
              alt,
              isTransparent: true,
            })
          }
          ;(svg as SVGSVGElement).style.cursor = 'zoom-in'
          svg.addEventListener('click', onClick)
          imageCleanups.push(() => svg.removeEventListener('click', onClick))
        }

        let pointerStart: {
          x: number
          y: number
          pointerId: number
          hadSelection: boolean
        } | null = null

        const pointerdownHandler = (ev: PointerEvent) => {
          if (ev.button !== 0) {
            pointerStart = null
            return
          }
          pointerStart = {
            x: ev.clientX,
            y: ev.clientY,
            pointerId: ev.pointerId,
            hadSelection: hasNonCollapsedSelection(doc.defaultView),
          }
        }

        const pointerupHandler = (ev: PointerEvent) => {
          const start = pointerStart
          pointerStart = null
          if (!start || start.pointerId !== ev.pointerId) return
          if (ev.defaultPrevented || !onToggleChromeRef.current) return
          if (ev.pointerType === 'mouse' && ev.detail >= 2) return
          const distance = Math.hypot(ev.clientX - start.x, ev.clientY - start.y)
          if (distance > TAP_MAX_MOVEMENT_PX) return
          if (start.hadSelection || hasNonCollapsedSelection(doc.defaultView)) {
            return
          }
          if (isInteractiveClickTarget(ev.target)) return
          onToggleChromeRef.current()
        }

        const pointercancelHandler = () => {
          pointerStart = null
        }

        doc.addEventListener('keydown', handleIframeKeydown)
        doc.addEventListener('mouseup', mouseupHandler)
        doc.addEventListener('selectionchange', selectionHandler)
        doc.addEventListener('pointerdown', pointerdownHandler)
        doc.addEventListener('pointerup', pointerupHandler)
        doc.addEventListener('pointercancel', pointercancelHandler)

        docEntriesRef.current.push({
          doc,
          index,
          keydownHandler: handleIframeKeydown,
          mouseupHandler,
          selectionHandler,
          pointerdownHandler,
          pointerupHandler,
          pointercancelHandler,
          imageCleanups,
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
          view.style.overflow = 'hidden'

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
          view.addEventListener('link', handleLink)
          view.addEventListener('create-overlay', handleCreateOverlay)
          view.addEventListener('draw-annotation', handleDrawAnnotation)
          view.addEventListener('show-annotation', handleShowAnnotation)

          const initialPrefs = preferencesRef.current
          prevFlowRef.current = initialPrefs.flow
          view.renderer?.setAttribute('flow', initialPrefs.flow)
          view.renderer?.setAttribute('gap', '5%')
          view.renderer?.setAttribute(
            'margin',
            window.innerWidth < 640 ? '16px' : '22px',
          )
          view.renderer?.setAttribute('max-block-size', '2000px')
          view.renderer?.setAttribute(
            'max-inline-size',
            `${initialPrefs.maxWidth}px`,
          )
          view.renderer?.setStyles?.(buildReaderCss(initialPrefs))

          setToc(normalizeToc(view.book?.toc))

          const savedCfi = initialCfiRef.current
          const targetHref = initialHrefRef.current
          if (savedCfi) {
            try {
              await view.init({ lastLocation: savedCfi, showTextStart: false })
            } catch {
              await view.init({ showTextStart: true })
            }
          } else if (targetHref) {
            await view.init({ showTextStart: true })
            await view.goTo(targetHref).catch(() => undefined)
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

      const narrowQuery =
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(max-width: 639px)')
          : null
      const syncMargin = () => {
        mountedView?.renderer?.setAttribute(
          'margin',
          (narrowQuery?.matches ?? window.innerWidth < 640) ? '16px' : '22px',
        )
      }
      narrowQuery?.addEventListener('change', syncMargin)
      window.addEventListener('keydown', handleKeydown)
      void mount()

      return () => {
        cancelled = true
        searchGenRef.current += 1
        narrowQuery?.removeEventListener('change', syncMargin)
        window.removeEventListener('keydown', handleKeydown)
        if (selectionTimerRef.current !== null) {
          window.clearTimeout(selectionTimerRef.current)
          selectionTimerRef.current = null
        }
        flushPendingProgress()

        for (const entry of docEntriesRef.current) {
          entry.doc.removeEventListener('keydown', entry.keydownHandler)
          entry.doc.removeEventListener('mouseup', entry.mouseupHandler)
          entry.doc.removeEventListener('selectionchange', entry.selectionHandler)
          entry.doc.removeEventListener('pointerdown', entry.pointerdownHandler)
          entry.doc.removeEventListener('pointerup', entry.pointerupHandler)
          entry.doc.removeEventListener('pointercancel', entry.pointercancelHandler)
          for (const cleanup of entry.imageCleanups) cleanup()
          entry.cleanupVisuals()
        }
        docEntriesRef.current = []

        if (mountedView) {
          const target = mountedView.book?.transformTarget
          target?.removeEventListener('load', handleTransformLoad)
          target?.removeEventListener('data', handleTransformData)
          mountedView.removeEventListener('load', handleSectionLoad)
          mountedView.removeEventListener('relocate', handleRelocate)
          mountedView.removeEventListener('link', handleLink)
          mountedView.removeEventListener('create-overlay', handleCreateOverlay)
          mountedView.removeEventListener('draw-annotation', handleDrawAnnotation)
          mountedView.removeEventListener('show-annotation', handleShowAnnotation)
          try {
            mountedView.clearSearch()
          } catch {
            // Ignore search cleanup errors.
          }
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
      renderer.setStyles?.(buildReaderCss(preferences, appThemeId))

      const enableVisualSafe =
        isDarkReaderTheme(
          resolveEffectiveReaderTheme(preferences, appThemeId),
        ) && preferences.visualSafeDark
      pruneDetachedDocs()
      const tempCleanups: Array<() => void> = []
      const contents = renderer.getContents?.() ?? []
      for (const item of contents) {
        if (item.doc && item.doc.isConnected) {
          tempCleanups.push(applyVisualSafeDarkMode(item.doc, enableVisualSafe))
          enforceThemeContrast(item.doc, preferences, appThemeId)
        }
      }

      if (flowChanged && savedCfi) {
        programmaticJumpUntilRef.current = Date.now() + 800
        void view.goTo(savedCfi).catch(() => undefined)
      }

      return () => {
        for (const cleanup of tempCleanups) {
          cleanup()
        }
      }
    }, [appThemeId, error, loading, preferences, pruneDetachedDocs])

    const handleHighlightSelection = async (
      color: HighlightColor,
      openNoteEditor: boolean,
    ) => {
      const sel = selectionBar
      if (!sel) return
      setSelectionBar(null)

      const docEntry = docEntriesRef.current.find(
        (entry) => entry.index === sel.sectionIndex,
      )
      docEntry?.doc.defaultView?.getSelection()?.removeAllRanges()

      const created = await onCreateHighlight({
        cfi: sel.cfi,
        quote: sel.quote,
        color,
        chapterTitle: lastChapterRef.current,
        openNoteEditor,
      })

      if (created?.cfi) {
        void viewRef.current
          ?.addAnnotation({
            value: created.cfi,
            color: created.color ?? color,
            note: created.note,
          })
          .catch(() => undefined)
      }
    }

    const handleCopySelection = async () => {
      if (!selectionBar) return
      try {
        await navigator.clipboard.writeText(selectionBar.quote)
      } catch {
        // Ignore clipboard errors when denied.
      }
      setSelectionBar(null)
    }

    const palette = resolveReaderPalette(preferences, appThemeId)

    return (
      <div
        className="relative h-full w-full overflow-hidden transition-colors duration-200"
        style={{ backgroundColor: palette.pageBg }}
      >
        <div
          className="absolute inset-0 h-full w-full overflow-hidden"
          style={{
            backgroundColor: palette.pageBg,
            paddingTop: 'env(safe-area-inset-top, 0px)',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          }}
          onPointerDown={(ev) => {
            if (ev.button !== 0) {
              outerPointerStartRef.current = null
              return
            }
            outerPointerStartRef.current = {
              x: ev.clientX,
              y: ev.clientY,
              pointerId: ev.pointerId,
              hadSelection: hasNonCollapsedSelection(window),
            }
          }}
          onPointerUp={(ev) => {
            const start = outerPointerStartRef.current
            outerPointerStartRef.current = null
            if (!start || start.pointerId !== ev.pointerId) return
            if (ev.defaultPrevented || !onToggleChromeRef.current) return
            if (ev.pointerType === 'mouse' && ev.detail >= 2) return
            const distance = Math.hypot(
              ev.clientX - start.x,
              ev.clientY - start.y,
            )
            if (distance > TAP_MAX_MOVEMENT_PX) return
            if (start.hadSelection || hasNonCollapsedSelection(window)) return
            if (isInteractiveClickTarget(ev.target)) return
            onToggleChromeRef.current()
          }}
          onPointerCancel={() => {
            outerPointerStartRef.current = null
          }}
        >
          <div
            ref={containerRef}
            className="h-full w-full overflow-hidden"
            aria-label={book.title}
          />

          {loading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-forest-bg/90 text-forest-muted">
              <Loader2 className="h-6 w-6 animate-spin text-forest-accent" />
              <p className="text-sm">Opening book…</p>
            </div>
          )}

          {error && (
            <div className="absolute inset-0 flex items-center justify-center bg-forest-bg p-6">
              <div className="max-w-md rounded-xl border border-red-500/30 bg-forest-surface p-6 text-center">
                <h2 className="text-base font-semibold text-forest-text">
                  Could not render book
                </h2>
                <p className="mt-2 text-sm text-forest-muted">{error}</p>
              </div>
            </div>
          )}

          {selectionBar && (
            <div
              role="toolbar"
              aria-label="Selection actions"
              className="fixed z-40 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-forest-border bg-forest-surface/95 px-2 py-1.5 shadow-2xl backdrop-blur"
              style={{ left: selectionBar.x, top: selectionBar.y }}
            >
              {HIGHLIGHT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  title={`Highlight (${color})`}
                  aria-label={`Highlight ${color}`}
                  onClick={() => void handleHighlightSelection(color, false)}
                  className="h-5 w-5 rounded-full border border-forest-bg/60 transition-transform hover:scale-110"
                  style={{ backgroundColor: HIGHLIGHT_COLOR_HEX[color] }}
                />
              ))}
              <div className="mx-1 h-4 w-px bg-forest-border" />
              <button
                type="button"
                title="Highlight and add note"
                onClick={() => void handleHighlightSelection('amber', true)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-forest-text hover:bg-forest-elevated"
              >
                <StickyNote className="h-3.5 w-3.5 text-status-warn" />
                Note
              </button>
              <button
                type="button"
                title="Copy selected text"
                onClick={() => void handleCopySelection()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-forest-text hover:bg-forest-elevated"
              >
                <Copy className="h-3.5 w-3.5 text-forest-accent-hover" />
                Copy
              </button>
              {onDefineSelection && isDefinableSelection(selectionBar.quote) && (
                <button
                  type="button"
                  title="Define word offline and save to SM-2 flashcards"
                  onClick={() => {
                    onDefineSelection({
                      word: selectionBar.quote,
                      contextSentence: selectionBar.contextSentence,
                      cfi: selectionBar.cfi,
                    })
                    setSelectionBar(null)
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-status-ok hover:bg-forest-elevated"
                >
                  <BookOpen className="h-3.5 w-3.5 text-status-ok" />
                  Define
                </button>
              )}
            </div>
          )}

          {tocOpen && (
            <div className="absolute inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] top-[calc(60px+env(safe-area-inset-top))] z-20 flex">
              <div
                className="flex h-full w-80 max-w-[85vw] flex-col border-r border-forest-border bg-forest-bg/95 shadow-2xl backdrop-blur"
                role="dialog"
                aria-label="Table of contents"
              >
                <div className="flex items-center justify-between border-b border-forest-border px-4 py-3">
                  <h2 className="text-sm font-semibold text-forest-text">
                    Contents
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTocOpen(false)}
                    aria-label="Close table of contents"
                    className="rounded-md p-1 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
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
                    <p className="px-3 py-6 text-center text-sm text-forest-dim">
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

          {searchOpen && (
            <InBookSearchDrawer
              searching={searching}
              progress={searchProgress}
              results={searchResults}
              hasSearched={hasSearched}
              initialQuery={initialTarget?.query ?? ''}
              onSearch={(q) => void runInBookSearch(q)}
              onCancel={cancelInBookSearch}
              onSelect={(res) => {
                if (res.cfi) {
                  programmaticJumpUntilRef.current = Date.now() + 800
                  void viewRef.current?.goTo(res.cfi).catch(() => undefined)
                }
              }}
              onClose={onCloseSearch}
            />
          )}
        </div>

        {footnote && (
          <FootnotePopover
            footnote={footnote}
            onJump={(href) => {
              setFootnote(null)
              void viewRef.current?.goTo(href).catch(() => undefined)
            }}
            onClose={() => setFootnote(null)}
          />
        )}

        {lightbox && (
          <ImageLightbox visual={lightbox} onClose={() => setLightbox(null)} />
        )}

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
          className={`absolute inset-x-0 bottom-0 z-10 flex h-[calc(60px+env(safe-area-inset-bottom))] items-center justify-between border-t border-forest-border/80 bg-forest-bg/85 px-3 pb-[env(safe-area-inset-bottom)] text-xs text-forest-muted backdrop-blur-md transition-all duration-200 sm:px-4 ${
            chromeVisible
              ? 'translate-y-0 opacity-100'
              : 'pointer-events-none translate-y-full opacity-0'
          }`}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTocOpen((open) => !open)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-forest-border bg-forest-surface px-3 text-xs font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated"
            >
              <List className="h-4 w-4" />
              Contents
            </button>
            <span className="hidden text-forest-muted sm:inline">
              {locationLabel || `${Math.round(fraction * 100)}%`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goPrev}
              disabled={loading || Boolean(error)}
              aria-label="Previous page"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-forest-border bg-forest-surface px-3 font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Prev</span>
            </button>
            <span className="min-w-[3rem] text-center tabular-nums text-forest-muted">
              {Math.round(fraction * 100)}%
            </span>
            <button
              type="button"
              onClick={goNext}
              disabled={loading || Boolean(error)}
              aria-label="Next page"
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-forest-border bg-forest-surface px-3 font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </footer>
      </div>
    )
  },
)
