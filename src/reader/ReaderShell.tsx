import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Clock,
  Compass,
  FolderKey,
  FolderX,
  GraduationCap,
  Highlighter,
  List,
  Loader2,
  Maximize2,
  Minimize2,
  MoreVertical,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react'
import {
  computeReadingStats,
  DEFAULT_READING_WPM,
  estimateBookEta,
  formatEtaCompact,
} from '../analytics/readingAnalytics'
import { findSimilarBooks } from '../analytics/tfidfRecommender'
import { useReadingSession } from '../analytics/useReadingSession'
import { sanitizeText } from '../security/sanitizer'
import {
  deleteAnnotationRecord,
  getProgress,
  getReaderPreferences,
  listAllSearchIndexes,
  listAnnotationsByBook,
  listReadingSessions,
  listVocabularyCards,
  saveAnnotation,
  saveReaderPreferences,
  saveVocabularyCard,
  updateBookLastOpened,
  updateBookMetadata,
} from '../storage/db'
import {
  FolderFileMissingError,
  FolderPermissionError,
  readMountedBookFile,
} from '../storage/folderMount'
import { binaryStorage } from '../storage/opfs'
import { useAppTheme } from '../theme/appThemes'
import {
  DEFAULT_READER_PREFERENCES,
  type AnnotationRecord,
  type BookRecord,
  type HighlightColor,
  type PendingJumpTarget,
  type ReaderPreferences,
  type ReadingProgress,
  type ShelfRecord,
} from '../types/book'
import { AnnotationsDrawer } from './AnnotationsDrawer'
import type { EpubReaderHandle } from './EpubReader'
import {
  enterFullscreen,
  exitFullscreen,
  getFullscreenElement,
  isFullscreenSupported,
  subscribeFullscreenChange,
} from './fullscreen'
import type { PdfReaderHandle } from './PdfReader'
import { resolveReaderPalette } from './readerStyles'
import { ReaderSettingsDrawer } from './ReaderSettingsDrawer'

const INITIAL_AUTOHIDE_MS = 2500
const REVEAL_AUTOHIDE_MS = 2500
const RESUME_AUTOHIDE_MS = 2500

const EpubReader = lazy(() =>
  import('./EpubReader').then((module) => ({ default: module.EpubReader })),
)
const PdfReader = lazy(() =>
  import('./PdfReader').then((module) => ({ default: module.PdfReader })),
)

interface ErrorBoundaryProps {
  children: ReactNode
  onBack: () => void
}

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

class ReaderErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Unexpected reader error.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Reader error boundary caught error:', error, info)
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full flex-col items-center justify-center bg-forest-bg p-6 text-center">
          <div className="max-w-md rounded-xl border border-red-500/30 bg-forest-surface p-6">
            <AlertTriangle className="mx-auto h-8 w-8 text-status-danger" />
            <h2 className="mt-3 text-base font-semibold text-forest-text">
              Reader encountered an error
            </h2>
            <p className="mt-2 text-sm text-forest-muted">{this.state.message}</p>
            <button
              type="button"
              onClick={this.props.onBack}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-forest-accent px-4 py-2 text-sm font-medium text-forest-on-accent transition-colors hover:bg-forest-accent-hover"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Library
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function ReaderChunkFallback({ label }: { label: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-forest-bg text-forest-muted">
      <Loader2 className="h-6 w-6 animate-spin text-forest-accent" />
      <p className="text-sm">{label}</p>
    </div>
  )
}

interface ReaderShellProps {
  book: BookRecord
  libraryBooks?: BookRecord[]
  libraryShelves?: ShelfRecord[]
  initialTarget?: PendingJumpTarget | null
  onBookUpdated: (book: BookRecord) => void
  onProgressUpdated?: (fraction: number, page?: number) => void
  onOpenBook?: (book: BookRecord) => void
  onBack: () => void
}

export function ReaderShell({
  book,
  libraryBooks = [],
  libraryShelves = [],
  initialTarget,
  onBookUpdated,
  onProgressUpdated,
  onOpenBook,
  onBack,
}: ReaderShellProps) {
  const { themeId: appThemeId } = useAppTheme()
  const [blob, setBlob] = useState<Blob | null>(null)
  const [initialProgress, setInitialProgress] = useState<
    ReadingProgress | undefined
  >(undefined)
  const [preferences, setPreferences] = useState<ReaderPreferences>(
    DEFAULT_READER_PREFERENCES,
  )
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>([])
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [annotationsOpen, setAnnotationsOpen] = useState(false)
  const [similarOpen, setSimilarOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [chromeVisible, setChromeVisible] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(
    () => getFullscreenElement() !== null,
  )
  const [headerHovered, setHeaderHovered] = useState(false)
  const [footerHovered, setFooterHovered] = useState(false)
  const [barFocused, setBarFocused] = useState(false)
  const [readerOverlayOpen, setReaderOverlayOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(Boolean(initialTarget?.query))
  const [focusedAnnotationId, setFocusedAnnotationId] = useState<string | null>(
    null,
  )
  const [progressFraction, setProgressFraction] = useState(0)
  const [progressLabel, setProgressLabel] = useState('')
  const [wpmState, setWpmState] = useState<{
    averageWpm: number
    isPersonalized: boolean
  }>({ averageWpm: DEFAULT_READING_WPM, isPersonalized: false })
  const [searchTextByBookId, setSearchTextByBookId] = useState<
    Map<string, string>
  >(() => new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [permissionFolderName, setPermissionFolderName] = useState<
    string | null
  >(null)
  const [fileMissing, setFileMissing] = useState(false)
  const [grantingAccess, setGrantingAccess] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [defineDraft, setDefineDraft] = useState<{
    word: string
    partOfSpeech: string
    definition: string
    contextSentence?: string
    cfi: string
    loading: boolean
    ipa?: string
    inflectionNote?: string
    senses: Array<{ partOfSpeech: string; definition: string }>
    selectedSenseIndex: number
    sourceBadge?: 'Wiktionary Offline' | 'Custom Pack' | 'Starter'
    sourceLabel: string
  } | null>(null)
  const [savingVocab, setSavingVocab] = useState(false)

  const bookRef = useRef(book)
  const libraryBooksRef = useRef(libraryBooks)
  const epubRef = useRef<EpubReaderHandle | null>(null)
  const pdfRef = useRef<PdfReaderHandle | null>(null)
  const toolsMenuRef = useRef<HTMLDivElement | null>(null)
  const toastTimerRef = useRef<number | null>(null)
  const autoHideTimerRef = useRef<number | null>(null)
  const nextAutoHideDelayRef = useRef(INITIAL_AUTOHIDE_MS)
  const chromeVisibleRef = useRef(chromeVisible)
  const chromePausedRef = useRef(false)
  const defineGenRef = useRef(0)

  const effectivePalette = useMemo(
    () => resolveReaderPalette(preferences, appThemeId),
    [appThemeId, preferences],
  )
  const fullscreenSupported = useMemo(() => isFullscreenSupported(), [])
  const bookReady =
    !loading && !error && !permissionFolderName && Boolean(blob)
  const chromePaused =
    toolsOpen ||
    settingsOpen ||
    annotationsOpen ||
    similarOpen ||
    searchOpen ||
    Boolean(defineDraft) ||
    readerOverlayOpen ||
    headerHovered ||
    footerHovered ||
    barFocused ||
    !bookReady

  const clearAutoHide = useCallback(() => {
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current)
      autoHideTimerRef.current = null
    }
  }, [])

  const resetBarInteraction = useCallback(() => {
    setHeaderHovered(false)
    setFooterHovered(false)
    setBarFocused(false)
  }, [])

  useEffect(() => {
    chromeVisibleRef.current = chromeVisible
  }, [chromeVisible])

  useEffect(() => {
    chromePausedRef.current = chromePaused
  }, [chromePaused])

  // Sync fullscreen state with browser changes (e.g. Esc or Android back gesture)
  useEffect(() => {
    return subscribeFullscreenChange((active) => {
      setIsFullscreen(active)
    })
  }, [])

  // Exit fullscreen cleanly when leaving the reader
  useEffect(() => {
    return () => {
      clearAutoHide()
      if (getFullscreenElement()) {
        void exitFullscreen()
      }
    }
  }, [clearAutoHide])

  // Auto-hide reader bars after opening, revealing, or leaving interaction
  useEffect(() => {
    if (!bookReady || !chromeVisible || chromePaused) {
      clearAutoHide()
      return
    }
    const delay = nextAutoHideDelayRef.current
    nextAutoHideDelayRef.current = RESUME_AUTOHIDE_MS
    autoHideTimerRef.current = window.setTimeout(() => {
      autoHideTimerRef.current = null
      setHeaderHovered(false)
      setFooterHovered(false)
      setBarFocused(false)
      setChromeVisible(false)
    }, delay)
    return clearAutoHide
  }, [bookReady, chromePaused, chromeVisible, clearAutoHide])

  const handleToggleChrome = useCallback(() => {
    if (chromeVisibleRef.current) {
      clearAutoHide()
      resetBarInteraction()
      chromeVisibleRef.current = false
      setChromeVisible(false)
    } else {
      nextAutoHideDelayRef.current = REVEAL_AUTOHIDE_MS
      chromeVisibleRef.current = true
      setChromeVisible(true)
    }
  }, [clearAutoHide, resetBarInteraction])

  const handlePageTurn = useCallback(() => {
    if (chromeVisibleRef.current && !chromePausedRef.current) {
      clearAutoHide()
      resetBarInteraction()
      chromeVisibleRef.current = false
      setChromeVisible(false)
    }
  }, [clearAutoHide, resetBarInteraction])

  const handleToggleFullscreen = useCallback(async () => {
    setToolsOpen(false)
    if (!fullscreenSupported) {
      handleToggleChrome()
      return
    }
    if (!getFullscreenElement()) {
      clearAutoHide()
      resetBarInteraction()
      chromeVisibleRef.current = false
      setChromeVisible(false)
      await enterFullscreen(document.documentElement)
    } else {
      nextAutoHideDelayRef.current = REVEAL_AUTOHIDE_MS
      await exitFullscreen()
      chromeVisibleRef.current = true
      setChromeVisible(true)
    }
  }, [clearAutoHide, fullscreenSupported, handleToggleChrome, resetBarInteraction])

  // Keyboard shortcuts: H toggles bars, F toggles fullscreen, Esc closes Tools or shows bars
  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return
      }
      const key = event.key.toLowerCase()
      const modalOpen = Boolean(defineDraft)
      if (!event.ctrlKey && !event.metaKey && !event.altKey && !modalOpen) {
        if (key === 'h') {
          event.preventDefault()
          handleToggleChrome()
          return
        }
        if (key === 'f') {
          event.preventDefault()
          void handleToggleFullscreen()
          return
        }
      }
      if (event.key === 'Escape') {
        if (toolsOpen) {
          setToolsOpen(false)
        } else if (
          !searchOpen &&
          !annotationsOpen &&
          !settingsOpen &&
          !similarOpen &&
          !defineDraft &&
          !readerOverlayOpen
        ) {
          nextAutoHideDelayRef.current = REVEAL_AUTOHIDE_MS
          setChromeVisible(true)
        }
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [
    annotationsOpen,
    defineDraft,
    handleToggleChrome,
    handleToggleFullscreen,
    readerOverlayOpen,
    searchOpen,
    settingsOpen,
    similarOpen,
    toolsOpen,
  ])

  useEffect(() => {
    if (!toolsOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (
        toolsMenuRef.current &&
        !toolsMenuRef.current.contains(event.target as Node)
      ) {
        setToolsOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [toolsOpen])

  useEffect(() => {
    bookRef.current = book
  }, [book])

  useEffect(() => {
    libraryBooksRef.current = libraryBooks
  }, [libraryBooks])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null
      setToast(null)
    }, 2000)
  }, [])

  const applyLoadedBook = useCallback(
    (
      storedBlob: Blob,
      progress: ReadingProgress | undefined,
      loadedAnnotations: AnnotationRecord[],
    ) => {
      void updateBookLastOpened(book.id).catch(() => undefined)
      setBlob(storedBlob)
      setInitialProgress(progress)
      setAnnotations(loadedAnnotations)
      setProgressFraction(progress?.fraction ?? 0)
      setProgressLabel(
        progress?.page && progress?.totalPages
          ? `Page ${progress.page} / ${progress.totalPages}`
          : '',
      )
      setPermissionFolderName(null)
      setFileMissing(false)
      setError(null)
      nextAutoHideDelayRef.current = INITIAL_AUTOHIDE_MS
      chromeVisibleRef.current = true
      setChromeVisible(true)
      resetBarInteraction()
      setReaderOverlayOpen(false)
      setLoading(false)
    },
    [book.id, resetBarInteraction],
  )

  useEffect(() => {
    let cancelled = false

    const loadBook = async () => {
      setLoading(true)
      setError(null)
      setPermissionFolderName(null)
      setFileMissing(false)
      try {
        const currentBook = bookRef.current
        const isLinked = currentBook.storageType === 'folder'
        const [
          storedBlob,
          progress,
          savedPrefs,
          loadedAnnotations,
          loadedSessions,
          loadedIndexes,
        ] = await Promise.all([
          isLinked
            ? readMountedBookFile(currentBook)
            : binaryStorage.read(currentBook.id),
          getProgress(currentBook.id),
          getReaderPreferences(),
          listAnnotationsByBook(currentBook.id),
          listReadingSessions().catch(() => []),
          listAllSearchIndexes().catch(() => []),
        ])
        if (cancelled) return

        setPreferences(savedPrefs)
        const stats = computeReadingStats(
          loadedSessions,
          libraryBooksRef.current,
        )
        setWpmState({
          averageWpm: stats.averageWpm,
          isPersonalized: stats.isWpmPersonalized,
        })
        const nextTextMap = new Map<string, string>()
        for (const entry of loadedIndexes) {
          const text = entry.chunks
            .slice(0, 6)
            .map((chunk) => chunk.text)
            .join(' ')
            .slice(0, 12_000)
          if (text) nextTextMap.set(entry.bookId, text)
        }
        setSearchTextByBookId(nextTextMap)

        if (!storedBlob) {
          setError(
            'Book binary could not be found in local storage. Try re-importing the file.',
          )
          setLoading(false)
          return
        }

        applyLoadedBook(storedBlob, progress, loadedAnnotations)
      } catch (err: unknown) {
        if (cancelled) return
        if (err instanceof FolderPermissionError) {
          setPermissionFolderName(err.folderName)
          setError(err.message)
          setLoading(false)
          return
        }
        if (err instanceof FolderFileMissingError) {
          setFileMissing(true)
          setError(err.message)
          setLoading(false)
          return
        }
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load book from local storage.',
        )
        setLoading(false)
      }
    }

    void loadBook()
    return () => {
      cancelled = true
    }
  }, [
    applyLoadedBook,
    book.id,
    book.fileName,
    book.storageType,
    book.folderId,
    book.relativePath,
  ])

  const handleGrantFolderAccess = useCallback(async () => {
    setGrantingAccess(true)
    setError(null)
    try {
      const [file, progress, loadedAnnotations] = await Promise.all([
        readMountedBookFile(book, { requestPermission: true }),
        getProgress(book.id),
        listAnnotationsByBook(book.id),
      ])
      applyLoadedBook(file, progress, loadedAnnotations)
    } catch (err: unknown) {
      if (err instanceof FolderPermissionError) {
        setPermissionFolderName(err.folderName)
        setError(
          `Permission was not granted for "${err.folderName}". Allow read access to open this book.`,
        )
      } else if (err instanceof FolderFileMissingError) {
        setPermissionFolderName(null)
        setFileMissing(true)
        setError(err.message)
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to read file from the mounted folder.',
        )
      }
    } finally {
      setGrantingAccess(false)
    }
  }, [applyLoadedBook, book])

  const handlePreferencesChange = useCallback((next: ReaderPreferences) => {
    setPreferences(next)
    void saveReaderPreferences(next).catch((err: unknown) => {
      console.warn('Failed to persist reader preferences:', err)
    })
  }, [])

  const handleToggleFinished = useCallback(async () => {
    if (updatingStatus) return
    setUpdatingStatus(true)
    try {
      const nextStatus = book.status === 'finished' ? 'reading' : 'finished'
      const updated = await updateBookMetadata(book.id, { status: nextStatus })
      if (updated) {
        onBookUpdated(updated)
      }
    } finally {
      setUpdatingStatus(false)
    }
  }, [book.id, book.status, onBookUpdated, updatingStatus])

  const handleCreateHighlight = useCallback(
    async (payload: {
      cfi: string
      quote: string
      color: HighlightColor
      chapterTitle?: string
      openNoteEditor: boolean
    }): Promise<AnnotationRecord | undefined> => {
      const now = Date.now()
      const record: AnnotationRecord = {
        id: crypto.randomUUID(),
        bookId: book.id,
        type: 'highlight',
        color: payload.color,
        cfi: payload.cfi,
        chapterTitle: payload.chapterTitle,
        quote: sanitizeText(payload.quote),
        createdAt: now,
        updatedAt: now,
      }
      await saveAnnotation(record)
      setAnnotations((prev) => [record, ...prev])
      if (payload.openNoteEditor) {
        setFocusedAnnotationId(record.id)
        setSettingsOpen(false)
        setSearchOpen(false)
        setAnnotationsOpen(true)
      } else {
        showToast('Highlight saved')
      }
      return record
    },
    [book.id, showToast],
  )

  const handleBookmarkCurrentSpot = useCallback(async () => {
    const now = Date.now()
    if (book.format === 'pdf') {
      const page = pdfRef.current?.getCurrentPage() ?? 1
      const record: AnnotationRecord = {
        id: crypto.randomUUID(),
        bookId: book.id,
        type: 'bookmark',
        page,
        quote: `Page ${page}`,
        createdAt: now,
        updatedAt: now,
      }
      await saveAnnotation(record)
      setAnnotations((prev) => [record, ...prev])
      showToast(`Bookmarked page ${page}`)
      return
    }

    const loc = epubRef.current?.getCurrentLocation()
    if (!loc?.cfi) return
    const label = loc.chapterTitle || `${Math.round(progressFraction * 100)}%`
    const record: AnnotationRecord = {
      id: crypto.randomUUID(),
      bookId: book.id,
      type: 'bookmark',
      cfi: loc.cfi,
      chapterTitle: loc.chapterTitle,
      quote: label,
      createdAt: now,
      updatedAt: now,
    }
    await saveAnnotation(record)
    setAnnotations((prev) => [record, ...prev])
    showToast('Bookmark saved')
  }, [book.format, book.id, progressFraction, showToast])

  const handleAddPdfPageNote = useCallback(
    async (page: number) => {
      const now = Date.now()
      const record: AnnotationRecord = {
        id: crypto.randomUUID(),
        bookId: book.id,
        type: 'note',
        color: 'amber',
        page,
        quote: `Note on page ${page}`,
        note: '',
        createdAt: now,
        updatedAt: now,
      }
      await saveAnnotation(record)
      setAnnotations((prev) => [record, ...prev])
      setFocusedAnnotationId(record.id)
      setSettingsOpen(false)
      setSearchOpen(false)
      setAnnotationsOpen(true)
    },
    [book.id],
  )

  const handleUpdateAnnotationNote = useCallback(
    async (id: string, note: string) => {
      const target = annotations.find((item) => item.id === id)
      if (!target) return
      const updated: AnnotationRecord = {
        ...target,
        note: note || undefined,
        updatedAt: Date.now(),
      }
      await saveAnnotation(updated)
      setAnnotations((prev) =>
        prev.map((item) => (item.id === id ? updated : item)),
      )
    },
    [annotations],
  )

  const handleDeleteAnnotation = useCallback(async (ann: AnnotationRecord) => {
    await deleteAnnotationRecord(ann.id)
    setAnnotations((prev) => prev.filter((item) => item.id !== ann.id))
    if (ann.cfi && ann.type === 'highlight') {
      epubRef.current?.syncAnnotationRemoved(ann.cfi)
    }
    setFocusedAnnotationId((prev) => (prev === ann.id ? null : prev))
  }, [])

  const handleJumpToAnnotation = useCallback(
    (ann: AnnotationRecord) => {
      setAnnotationsOpen(false)
      if (book.format === 'pdf' && ann.page !== undefined) {
        pdfRef.current?.goToPage(ann.page)
      } else if (ann.cfi) {
        void epubRef.current?.goToTarget({ cfi: ann.cfi })
      }
    },
    [book.format],
  )

  const handleOpenAnnotation = useCallback((annotationId: string) => {
    setFocusedAnnotationId(annotationId)
    setChromeVisible(true)
    setToolsOpen(false)
    setSettingsOpen(false)
    setSearchOpen(false)
    setAnnotationsOpen(true)
  }, [])

  const handleDefineSelection = useCallback(
    async (payload: {
      word: string
      contextSentence?: string
      cfi: string
    }) => {
      const cleanWord = sanitizeText(payload.word).trim()
      if (!cleanWord) return
      const gen = defineGenRef.current + 1
      defineGenRef.current = gen
      setDefineDraft({
        word: cleanWord,
        partOfSpeech: '',
        definition: '',
        contextSentence: payload.contextSentence,
        cfi: payload.cfi,
        loading: true,
        senses: [],
        selectedSenseIndex: 0,
        sourceLabel: 'Looking up offline dictionary…',
      })
      const dict = await import('../study/offlineDictionary')
      const lookup = await dict.lookupOfflineWordAsync(cleanWord)
      if (defineGenRef.current !== gen) return

      const topSense = lookup?.senses[0]
      const sourceBadge =
        lookup?.source === 'wiktionary'
          ? 'Wiktionary Offline'
          : lookup?.source === 'custom'
            ? 'Custom Pack'
            : lookup?.source === 'starter'
              ? 'Starter'
              : undefined
      setDefineDraft({
        word: cleanWord,
        partOfSpeech: topSense?.partOfSpeech ?? '',
        definition: topSense?.definition ?? '',
        contextSentence: payload.contextSentence,
        cfi: payload.cfi,
        loading: false,
        ipa: lookup?.ipa,
        inflectionNote: lookup?.inflectionNote,
        senses: lookup?.senses ?? [],
        selectedSenseIndex: 0,
        sourceBadge,
        sourceLabel: lookup
          ? sourceBadge ?? 'Offline dictionary'
          : 'Not found offline — enter a definition below',
      })
    },
    [],
  )

  const handleSaveDefinedCard = useCallback(async () => {
    if (!defineDraft || savingVocab) return
    const cleanWord = sanitizeText(defineDraft.word).trim()
    const cleanDef = sanitizeText(defineDraft.definition).trim()
    if (!cleanWord || !cleanDef) return

    setSavingVocab(true)
    try {
      const [{ normalizeWord }, { createNewVocabularyCard }, existingCards] =
        await Promise.all([
          import('../study/offlineDictionary'),
          import('../study/sm2'),
          listVocabularyCards(),
        ])
      const normalized = normalizeWord(cleanWord)
      const existing = existingCards.find(
        (card) => card.normalizedWord === normalized,
      )
      const now = Date.now()
      const card = existing
        ? {
            ...existing,
            word: cleanWord,
            partOfSpeech: sanitizeText(defineDraft.partOfSpeech).trim() || undefined,
            definition: cleanDef,
            contextSentence: defineDraft.contextSentence
              ? sanitizeText(defineDraft.contextSentence)
              : existing.contextSentence,
            bookId: book.id,
            bookTitle: book.title,
            cfi: defineDraft.cfi,
            updatedAt: now,
          }
        : createNewVocabularyCard(
            {
              word: cleanWord,
              normalizedWord: normalized,
              partOfSpeech:
                sanitizeText(defineDraft.partOfSpeech).trim() || undefined,
              definition: cleanDef,
              contextSentence: defineDraft.contextSentence
                ? sanitizeText(defineDraft.contextSentence)
                : undefined,
              bookId: book.id,
              bookTitle: book.title,
              cfi: defineDraft.cfi,
            },
            now,
          )
      await saveVocabularyCard(card)
      setDefineDraft(null)
      showToast(
        existing ? `Updated “${cleanWord}” flashcard` : `Saved “${cleanWord}” to flashcards`,
      )
    } finally {
      setSavingVocab(false)
    }
  }, [book.id, book.title, defineDraft, savingVocab, showToast])

  const { recordActivity } = useReadingSession(
    book,
    !loading && !error && !permissionFolderName && Boolean(blob),
    progressFraction,
  )

  const handleProgressChange = useCallback(
    (fraction: number, label: string, page?: number) => {
      setProgressFraction(fraction)
      setProgressLabel(label)
      recordActivity()
      onProgressUpdated?.(fraction, page)
    },
    [onProgressUpdated, recordActivity],
  )

  const bookEta = useMemo(
    () =>
      estimateBookEta(
        book,
        progressFraction,
        wpmState.averageWpm,
        wpmState.isPersonalized,
      ),
    [book, progressFraction, wpmState.averageWpm, wpmState.isPersonalized],
  )

  const shelfNameMap = useMemo(
    () => new Map(libraryShelves.map((shelf) => [shelf.id, shelf.name])),
    [libraryShelves],
  )
  const similarBooks = useMemo(
    () =>
      libraryBooks.length >= 2
        ? findSimilarBooks(book.id, libraryBooks, searchTextByBookId, 4, shelfNameMap)
        : [],
    [book.id, libraryBooks, searchTextByBookId, shelfNameMap],
  )

  const togglePanel = (
    panel: 'search' | 'annotations' | 'settings' | 'similar',
  ) => {
    setChromeVisible(true)
    setToolsOpen(false)
    setSearchOpen((prev) => (panel === 'search' ? !prev : false))
    setAnnotationsOpen((prev) => (panel === 'annotations' ? !prev : false))
    setSettingsOpen((prev) => (panel === 'settings' ? !prev : false))
    setSimilarOpen((prev) => (panel === 'similar' ? !prev : false))
    if (panel !== 'annotations') setFocusedAnnotationId(null)
  }

  const percent = Math.round(Math.min(1, Math.max(0, progressFraction)) * 100)
  const isFinished = book.status === 'finished'

  return (
    <div
      className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-forest-bg text-forest-text"
      onKeyDownCapture={recordActivity}
      onPointerDownCapture={recordActivity}
      onWheelCapture={recordActivity}
    >
      <header
        aria-hidden={!chromeVisible}
        onMouseEnter={() => {
          if (chromeVisible) setHeaderHovered(true)
        }}
        onMouseLeave={() => setHeaderHovered(false)}
        onFocusCapture={() => {
          if (chromeVisible) setBarFocused(true)
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setBarFocused(false)
          }
        }}
        className={`absolute inset-x-0 top-0 z-20 flex h-[calc(60px+env(safe-area-inset-top))] items-center justify-between gap-1.5 border-b border-forest-border/80 bg-forest-bg/85 px-2.5 pt-[env(safe-area-inset-top)] backdrop-blur-md transition-all duration-200 sm:gap-2 sm:px-4 ${
          chromeVisible
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none -translate-y-full opacity-0'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Library"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-forest-border bg-forest-surface px-2.5 text-xs font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Library</span>
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold text-forest-text">
              {book.title}
            </h1>
            <p className="hidden truncate text-[11px] text-forest-muted sm:block">
              {book.author}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <div
            className="hidden items-center gap-2 pr-1 text-xs tabular-nums text-forest-muted lg:flex"
            title={progressLabel || `${percent}% complete`}
          >
            {bookEta && (
              <span className="inline-flex items-center gap-1 rounded-full border border-forest-border bg-forest-surface px-2 py-0.5 text-[10px] text-forest-muted">
                <Clock className="h-2.5 w-2.5 text-forest-accent" />
                {bookEta.bookRemainingMinutes <= 0
                  ? 'Done'
                  : `~${formatEtaCompact(bookEta.bookRemainingMinutes)} left`}
              </span>
            )}
            <span className="min-w-[2.25rem] text-right">{percent}%</span>
          </div>

          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => void handleToggleFullscreen()}
            aria-label={
              fullscreenSupported
                ? isFullscreen
                  ? 'Exit fullscreen (F)'
                  : 'Enter fullscreen (F)'
                : 'Immersive reading — hide bars (H)'
            }
            aria-pressed={fullscreenSupported ? isFullscreen : !chromeVisible}
            title={
              fullscreenSupported
                ? isFullscreen
                  ? 'Exit fullscreen (F)'
                  : 'Enter fullscreen (F)'
                : 'Immersive reading — hide bars (H)'
            }
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border px-2 text-xs font-medium transition-colors disabled:opacity-40 sm:px-2.5 ${
              isFullscreen
                ? 'border-forest-accent/60 bg-forest-accent/15 text-forest-text'
                : 'border-forest-border bg-forest-surface text-forest-text hover:border-forest-border hover:bg-forest-elevated'
            }`}
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>

          {book.format !== 'pdf' && (
            <button
              type="button"
              disabled={loading || Boolean(error)}
              onClick={() => {
                setChromeVisible(true)
                epubRef.current?.toggleToc()
              }}
              aria-label="Table of contents"
              title="Table of contents"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-forest-border bg-forest-surface px-2.5 text-xs font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated disabled:opacity-40"
            >
              <List className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => togglePanel('settings')}
            aria-label="Reader display settings"
            aria-expanded={settingsOpen}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              settingsOpen
                ? 'border-forest-accent/60 bg-forest-accent/15 text-forest-text'
                : 'border-forest-border bg-forest-surface text-forest-text hover:border-forest-border hover:bg-forest-elevated'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Aa</span>
          </button>

          <div ref={toolsMenuRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setChromeVisible(true)
                setToolsOpen((open) => !open)
              }}
              aria-label="Reader tools"
              aria-haspopup="menu"
              aria-expanded={toolsOpen}
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                toolsOpen
                  ? 'border-forest-accent/60 bg-forest-accent/15 text-forest-text'
                  : 'border-forest-border bg-forest-surface text-forest-text hover:border-forest-border hover:bg-forest-elevated'
              }`}
            >
              <MoreVertical className="h-4 w-4" />
              <span className="hidden sm:inline">Tools</span>
            </button>

            {toolsOpen && (
              <div
                role="menu"
                aria-label="Reader tools"
                className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-forest-border bg-forest-surface p-1.5 text-xs shadow-2xl"
              >
                <div className="mb-1 flex items-center justify-between border-b border-forest-border px-3 py-2 text-[11px] text-forest-muted lg:hidden">
                  <span>{percent}% read</span>
                  {bookEta && (
                    <span>
                      {bookEta.bookRemainingMinutes <= 0
                        ? 'Done'
                        : `~${formatEtaCompact(bookEta.bookRemainingMinutes)} left`}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => togglePanel('search')}
                  className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left font-medium text-forest-text hover:bg-forest-elevated"
                >
                  <Search className="h-4 w-4 text-forest-accent" />
                  Search in book
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={loading || Boolean(error)}
                  onClick={() => {
                    setToolsOpen(false)
                    void handleBookmarkCurrentSpot()
                  }}
                  className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left font-medium text-forest-text hover:bg-forest-elevated disabled:opacity-40"
                >
                  <Bookmark className="h-4 w-4 text-forest-accent" />
                  Bookmark spot
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => togglePanel('annotations')}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-lg px-3 text-left font-medium text-forest-text hover:bg-forest-elevated"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Highlighter className="h-4 w-4 text-status-warn" />
                    Highlights &amp; Notes
                  </span>
                  {annotations.length > 0 && (
                    <span className="rounded bg-forest-elevated px-1.5 py-0.5 text-[10px] tabular-nums text-forest-muted">
                      {annotations.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={updatingStatus}
                  onClick={() => {
                    setToolsOpen(false)
                    void handleToggleFinished()
                  }}
                  className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left font-medium text-forest-text hover:bg-forest-elevated disabled:opacity-50"
                >
                  <CheckCircle2
                    className={`h-4 w-4 ${
                      isFinished ? 'text-status-ok' : 'text-forest-muted'
                    }`}
                  />
                  {isFinished ? 'Mark as Reading' : 'Mark Finished'}
                </button>

                {similarBooks.length > 0 && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => togglePanel('similar')}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left font-medium text-forest-text hover:bg-forest-elevated"
                  >
                    <Compass className="h-4 w-4 text-forest-accent" />
                    Similar in Library
                  </button>
                )}

                <div className="my-1 border-t border-forest-border pt-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleToggleFullscreen()}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-lg px-3 text-left font-medium text-forest-text hover:bg-forest-elevated"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      {isFullscreen ? (
                        <Minimize2 className="h-4 w-4 text-forest-accent" />
                      ) : (
                        <Maximize2 className="h-4 w-4 text-forest-accent" />
                      )}
                      {fullscreenSupported
                        ? isFullscreen
                          ? 'Exit Fullscreen'
                          : 'Enter Fullscreen'
                        : 'Immersive Reading (Hide Bars)'}
                    </span>
                    <kbd className="rounded border border-forest-border bg-forest-bg px-1.5 py-0.5 text-[10px] text-forest-muted">
                      {fullscreenSupported ? 'F' : 'H'}
                    </kbd>
                  </button>

                  {fullscreenSupported && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsOpen(false)
                        clearAutoHide()
                        resetBarInteraction()
                        setChromeVisible(false)
                      }}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-lg px-3 text-left text-forest-muted hover:bg-forest-elevated"
                    >
                      <span>Hide Bars</span>
                      <kbd className="rounded border border-forest-border bg-forest-bg px-1.5 py-0.5 text-[10px] text-forest-muted">
                        H
                      </kbd>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <main
        className="relative min-h-0 flex-1 overflow-hidden"
        style={{ backgroundColor: effectivePalette.outerBg }}
      >
        <ReaderErrorBoundary onBack={onBack}>
          {loading ? (
            <ReaderChunkFallback label="Preparing reader…" />
          ) : permissionFolderName ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="max-w-md rounded-xl border border-forest-accent/30 bg-forest-surface p-6">
                <FolderKey className="mx-auto h-8 w-8 text-forest-accent" />
                <h2 className="mt-3 text-base font-semibold text-forest-text">
                  Folder access required
                </h2>
                <p className="mt-2 text-sm text-forest-muted">
                  This linked book is read directly from{' '}
                  <strong className="font-medium text-forest-text">
                    {permissionFolderName}
                  </strong>{' '}
                  without copying it into browser storage. Grant read access to
                  continue reading.
                </p>
                {error && (
                  <p className="mt-2 text-xs text-status-warn">{error}</p>
                )}
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={grantingAccess}
                    onClick={() => void handleGrantFolderAccess()}
                    className="inline-flex items-center gap-2 rounded-lg bg-forest-accent px-4 py-2 text-sm font-medium text-forest-on-accent transition-colors hover:bg-forest-accent-hover disabled:opacity-60"
                  >
                    {grantingAccess ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FolderKey className="h-4 w-4" />
                    )}
                    Grant Read Access to Folder
                  </button>
                  <button
                    type="button"
                    onClick={onBack}
                    className="inline-flex items-center gap-2 rounded-lg border border-forest-border bg-forest-surface px-4 py-2 text-sm font-medium text-forest-text transition-colors hover:bg-forest-elevated"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Library
                  </button>
                </div>
              </div>
            </div>
          ) : error || !blob ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="max-w-md rounded-xl border border-forest-border bg-forest-surface p-6">
                {fileMissing ? (
                  <FolderX className="mx-auto h-8 w-8 text-status-warn" />
                ) : (
                  <AlertTriangle className="mx-auto h-8 w-8 text-status-warn" />
                )}
                <h2 className="mt-3 text-base font-semibold text-forest-text">
                  {fileMissing ? 'Linked file not found' : 'Unable to open book'}
                </h2>
                <p className="mt-2 text-sm text-forest-muted">
                  {error ?? 'Missing book data.'}
                </p>
                {fileMissing && (
                  <p className="mt-2 text-xs text-forest-dim">
                    Return to the library and click Rescan on the mounted folder
                    to update your library index.
                  </p>
                )}
                <button
                  type="button"
                  onClick={onBack}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-forest-accent px-4 py-2 text-sm font-medium text-forest-on-accent transition-colors hover:bg-forest-accent-hover"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to Library
                </button>
              </div>
            </div>
          ) : (
            <Suspense fallback={<ReaderChunkFallback label="Loading viewer…" />}>
              {book.format === 'pdf' ? (
                <PdfReader
                  ref={pdfRef}
                  book={book}
                  blob={blob}
                  pdfTheme={preferences.pdfTheme}
                  backgroundColor={effectivePalette.outerBg}
                  searchOpen={searchOpen}
                  chromeVisible={chromeVisible}
                  onToggleChrome={handleToggleChrome}
                  onPageTurn={handlePageTurn}
                  onFooterHoverChange={setFooterHovered}
                  onFooterFocusChange={setBarFocused}
                  onPdfThemeChange={(nextPdfTheme) =>
                    handlePreferencesChange({
                      ...preferences,
                      pdfTheme: nextPdfTheme,
                    })
                  }
                  onAddPageNote={(page) => void handleAddPdfPageNote(page)}
                  onCloseSearch={() => setSearchOpen(false)}
                  initialProgress={initialProgress}
                  initialTarget={initialTarget}
                  onProgressChange={handleProgressChange}
                />
              ) : (
                <EpubReader
                  ref={epubRef}
                  book={book}
                  blob={blob}
                  preferences={preferences}
                  annotations={annotations}
                  searchOpen={searchOpen}
                  chromeVisible={chromeVisible}
                  onToggleChrome={handleToggleChrome}
                  onToggleFullscreen={() => void handleToggleFullscreen()}
                  onPageTurn={handlePageTurn}
                  onFooterHoverChange={setFooterHovered}
                  onFooterFocusChange={setBarFocused}
                  onOverlayChange={setReaderOverlayOpen}
                  initialProgress={initialProgress}
                  initialTarget={initialTarget}
                  onProgressChange={handleProgressChange}
                  onCreateHighlight={handleCreateHighlight}
                  onOpenAnnotation={handleOpenAnnotation}
                  onDefineSelection={(payload) => void handleDefineSelection(payload)}
                  onCloseSearch={() => setSearchOpen(false)}
                />
              )}
            </Suspense>
          )}
        </ReaderErrorBoundary>

        {annotationsOpen && !loading && !error && !permissionFolderName && (
          <AnnotationsDrawer
            book={book}
            annotations={annotations}
            focusedAnnotationId={focusedAnnotationId}
            onJump={handleJumpToAnnotation}
            onUpdateNote={handleUpdateAnnotationNote}
            onDelete={handleDeleteAnnotation}
            onClose={() => {
              setAnnotationsOpen(false)
              setFocusedAnnotationId(null)
            }}
          />
        )}

        {similarOpen && !loading && !error && !permissionFolderName && (
          <aside
            aria-label="Similar books in your library"
            className="absolute right-3 top-3 z-40 w-80 max-w-[calc(100%-1.5rem)] rounded-xl border border-forest-border bg-forest-surface/95 p-3.5 shadow-2xl backdrop-blur"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold text-forest-text">
                <Compass className="h-3.5 w-3.5 text-forest-accent" />
                Similar in Your Library
              </h2>
              <button
                type="button"
                onClick={() => setSimilarOpen(false)}
                className="rounded px-1.5 py-0.5 text-[11px] text-forest-muted hover:bg-forest-elevated hover:text-forest-text"
              >
                Close
              </button>
            </div>
            <ul className="space-y-2">
              {similarBooks.map((match) => (
                <li
                  key={match.book.id}
                  className="rounded-lg border border-forest-border bg-forest-bg/70 p-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-forest-text">
                        {match.book.title}
                      </p>
                      <p className="truncate text-[11px] text-forest-muted">
                        {match.book.author}
                      </p>
                    </div>
                    <span className="shrink-0 rounded bg-forest-accent/15 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-forest-accent-hover">
                      {Math.round(match.score * 100)}%
                    </span>
                  </div>
                  {match.sharedTerms.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {match.sharedTerms.map((term) => (
                        <span
                          key={term}
                          className="rounded bg-forest-elevated px-1.5 py-0.5 text-[10px] text-forest-muted"
                        >
                          {term}
                        </span>
                      ))}
                    </div>
                  )}
                  {onOpenBook && (
                    <button
                      type="button"
                      onClick={() => {
                        setSimilarOpen(false)
                        onOpenBook(match.book)
                      }}
                      className="mt-2 w-full rounded-md border border-forest-accent/40 bg-forest-accent/10 py-1 text-[11px] font-medium text-forest-text transition-colors hover:bg-forest-accent/20"
                    >
                      Open Book
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </aside>
        )}

        {settingsOpen && !loading && !error && !permissionFolderName && (
          <ReaderSettingsDrawer
            format={book.format}
            preferences={preferences}
            onChange={handlePreferencesChange}
            onClose={() => setSettingsOpen(false)}
          />
        )}

        {defineDraft && (
          <div
            role="dialog"
            aria-label="Define word and save to flashcards"
            className="fixed bottom-16 right-4 z-50 w-96 max-w-[calc(100%-2rem)] rounded-2xl border border-emerald-500/40 bg-forest-surface/95 p-4 shadow-2xl backdrop-blur"
          >
            <div className="mb-2.5 flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest-text">
                    <GraduationCap className="h-4 w-4 shrink-0 text-status-ok" />
                    <span className="truncate">{defineDraft.word}</span>
                  </h2>
                  {defineDraft.ipa && (
                    <span className="rounded bg-forest-elevated px-1.5 py-0.5 font-mono text-[10px] text-forest-accent-hover">
                      {defineDraft.ipa}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-forest-muted">
                  {defineDraft.sourceBadge ? (
                    <span className="rounded border border-status-ok-border bg-status-ok-bg px-1.5 py-0.5 font-medium text-status-ok">
                      {defineDraft.sourceBadge}
                    </span>
                  ) : (
                    <span>{defineDraft.sourceLabel}</span>
                  )}
                  {defineDraft.inflectionNote && (
                    <span className="italic text-forest-muted">
                      {defineDraft.inflectionNote}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  defineGenRef.current += 1
                  setDefineDraft(null)
                }}
                aria-label="Close definition popover"
                className="rounded p-1 text-forest-muted hover:bg-forest-elevated hover:text-forest-text"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {defineDraft.loading ? (
              <div className="flex items-center gap-2 py-4 text-xs text-forest-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-status-ok" />
                <span>Looking up offline dictionary…</span>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {defineDraft.senses.length > 1 && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-forest-dim">
                      Senses (click to select)
                    </span>
                    <div className="flex max-h-28 flex-col gap-1 overflow-y-auto pr-1">
                      {defineDraft.senses.map((sense, idx) => {
                        const active = defineDraft.selectedSenseIndex === idx
                        return (
                          <button
                            key={`${sense.partOfSpeech}-${idx}`}
                            type="button"
                            onClick={() =>
                              setDefineDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      selectedSenseIndex: idx,
                                      partOfSpeech: sense.partOfSpeech,
                                      definition: sense.definition,
                                    }
                                  : null,
                              )
                            }
                            className={`rounded-lg border px-2 py-1 text-left text-[11px] leading-snug transition-colors ${
                              active
                                ? 'border-status-ok-border bg-status-ok-bg text-status-ok'
                                : 'border-forest-border bg-forest-bg/70 text-forest-muted hover:border-forest-border'
                            }`}
                          >
                            {sense.partOfSpeech && (
                              <span className="mr-1.5 font-mono text-[10px] text-forest-accent-hover">
                                {sense.partOfSpeech}
                              </span>
                            )}
                            <span className="line-clamp-2">{sense.definition}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                <input
                  type="text"
                  value={defineDraft.partOfSpeech}
                  onChange={(e) =>
                    setDefineDraft((prev) =>
                      prev ? { ...prev, partOfSpeech: e.target.value } : null,
                    )
                  }
                  placeholder="Part of speech (n., v., adj.)"
                  className="w-full rounded-lg border border-forest-border bg-forest-bg px-2.5 py-1.5 text-forest-text outline-none focus:border-emerald-500"
                />
                <textarea
                  rows={3}
                  value={defineDraft.definition}
                  onChange={(e) =>
                    setDefineDraft((prev) =>
                      prev ? { ...prev, definition: e.target.value } : null,
                    )
                  }
                  placeholder="Enter or refine definition…"
                  className="w-full rounded-lg border border-forest-border bg-forest-bg px-2.5 py-1.5 text-forest-text outline-none focus:border-emerald-500"
                />
                {defineDraft.contextSentence && (
                  <p className="line-clamp-2 border-l-2 border-forest-border pl-2 text-[11px] italic text-forest-muted">
                    “{defineDraft.contextSentence}”
                  </p>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      defineGenRef.current += 1
                      setDefineDraft(null)
                    }}
                    className="rounded-lg border border-forest-border px-3 py-1.5 text-forest-muted hover:bg-forest-elevated"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!defineDraft.definition.trim() || savingVocab}
                    onClick={() => void handleSaveDefinedCard()}
                    className="rounded-lg bg-forest-accent px-3 py-1.5 font-semibold text-forest-on-accent hover:bg-forest-accent-hover disabled:opacity-40"
                  >
                    {savingVocab ? 'Saving…' : 'Save to Flashcards'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {toast && (
          <div
            role="status"
            className="pointer-events-none fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-full border border-forest-accent/40 bg-forest-surface/95 px-4 py-1.5 text-xs font-medium text-forest-text shadow-xl backdrop-blur"
          >
            {toast}
          </div>
        )}
      </main>
    </div>
  )
}
