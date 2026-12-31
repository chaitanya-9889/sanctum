import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  Clock,
  Compass,
  FileOutput,
  FolderKey,
  FolderX,
  GraduationCap,
  Highlighter,
  Loader2,
  Search,
  SlidersHorizontal,
  Sparkles,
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
import type { PdfReaderHandle } from './PdfReader'
import { ReaderSettingsDrawer } from './ReaderSettingsDrawer'

const EpubReader = lazy(() =>
  import('./EpubReader').then((module) => ({ default: module.EpubReader })),
)
const PdfReader = lazy(() =>
  import('./PdfReader').then((module) => ({ default: module.PdfReader })),
)
const ConverterModal = lazy(() =>
  import('../converter/ConverterModal').then((module) => ({
    default: module.ConverterModal,
  })),
)
const EpubToPdfModal = lazy(() =>
  import('../converter/EpubToPdfModal').then((module) => ({
    default: module.EpubToPdfModal,
  })),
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
        <div className="flex h-full flex-col items-center justify-center bg-[#0b1120] p-6 text-center">
          <div className="max-w-md rounded-xl border border-red-500/30 bg-slate-900 p-6">
            <AlertTriangle className="mx-auto h-8 w-8 text-red-400" />
            <h2 className="mt-3 text-base font-semibold text-slate-100">
              Reader encountered an error
            </h2>
            <p className="mt-2 text-sm text-slate-400">{this.state.message}</p>
            <button
              type="button"
              onClick={this.props.onBack}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-sky-400"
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
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#0b1120] text-slate-300">
      <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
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
  onImportConverted?: (file: File) => Promise<BookRecord | undefined>
  onOpenBook?: (book: BookRecord) => void
  onBack: () => void
}

export function ReaderShell({
  book,
  libraryBooks = [],
  libraryShelves = [],
  initialTarget,
  onBookUpdated,
  onImportConverted,
  onOpenBook,
  onBack,
}: ReaderShellProps) {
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
  const [converterOpen, setConverterOpen] = useState(false)
  const [epubExportOpen, setEpubExportOpen] = useState(false)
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
  const toastTimerRef = useRef<number | null>(null)
  const defineGenRef = useRef(0)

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
      setLoading(false)
    },
    [book.id],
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
    (fraction: number, label: string) => {
      setProgressFraction(fraction)
      setProgressLabel(label)
      recordActivity()
    },
    [recordActivity],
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
      className="flex h-full w-full flex-col bg-[#0b1120] text-slate-100"
      onKeyDownCapture={recordActivity}
      onPointerDownCapture={recordActivity}
      onWheelCapture={recordActivity}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-3 py-2.5 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Library</span>
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-slate-100">
              {book.title}
            </h1>
            <p className="truncate text-xs text-slate-400">{book.author}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => togglePanel('search')}
            aria-label="Search in book"
            aria-expanded={searchOpen}
            title="Search in book"
            className={`inline-flex items-center rounded-lg border p-1.5 text-xs font-medium transition-colors ${
              searchOpen
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={loading || Boolean(error)}
            onClick={() => void handleBookmarkCurrentSpot()}
            aria-label="Bookmark current location"
            title="Bookmark current location"
            className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 disabled:opacity-40"
          >
            <Bookmark className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => togglePanel('annotations')}
            aria-label="Highlights and notes"
            aria-expanded={annotationsOpen}
            title="Highlights, notes & bookmarks"
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
              annotationsOpen
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
            }`}
          >
            <Highlighter className="h-3.5 w-3.5" />
            {annotations.length > 0 && (
              <span className="tabular-nums text-[10px]">
                {annotations.length}
              </span>
            )}
          </button>

          {book.format === 'pdf' &&
            !loading &&
            !error &&
            blob &&
            onImportConverted && (
              <button
                type="button"
                onClick={() => setConverterOpen(true)}
                aria-label="Convert PDF to EPUB"
                title="Convert this PDF to reflowable EPUB 3"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-slate-800 hover:text-sky-200"
              >
                <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                <span className="hidden xl:inline">Convert to EPUB</span>
              </button>
            )}

          {book.format === 'epub' && !loading && !error && blob && (
            <button
              type="button"
              onClick={() => setEpubExportOpen(true)}
              aria-label="Export EPUB as PDF"
              title="Export print-ready PDF"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-slate-800 hover:text-sky-200"
            >
              <FileOutput className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden xl:inline">Export PDF</span>
            </button>
          )}

          <button
            type="button"
            disabled={updatingStatus}
            onClick={() => void handleToggleFinished()}
            title={
              isFinished ? 'Mark as currently reading' : 'Mark book as finished'
            }
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              isFinished
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600 hover:bg-slate-800'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">
              {isFinished ? 'Finished' : 'Mark Finished'}
            </span>
          </button>

          {similarBooks.length > 0 && (
            <button
              type="button"
              onClick={() => togglePanel('similar')}
              aria-label="Similar books in library"
              aria-expanded={similarOpen}
              title="Similar books in your library"
              className={`inline-flex items-center rounded-lg border p-1.5 text-xs font-medium transition-colors ${
                similarOpen
                  ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
              }`}
            >
              <Compass className="h-3.5 w-3.5 text-sky-400" />
            </button>
          )}

          <button
            type="button"
            onClick={() => togglePanel('settings')}
            aria-label="Reader display settings"
            aria-expanded={settingsOpen}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors ${
              settingsOpen
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Aa</span>
          </button>

          <div
            className="hidden items-center gap-2 text-xs tabular-nums text-slate-300 md:flex"
            title={progressLabel || `${percent}% complete`}
          >
            {bookEta && (
              <span className="hidden items-center gap-1 rounded-full border border-slate-800 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-400 xl:inline-flex">
                <Clock className="h-2.5 w-2.5 text-sky-400" />
                {bookEta.bookRemainingMinutes <= 0
                  ? 'Done'
                  : `~${formatEtaCompact(bookEta.bookRemainingMinutes)} left`}
                {bookEta.isPersonalized ? ` · ${bookEta.effectiveWpm} WPM` : ''}
              </span>
            )}
            <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-slate-800 xl:block">
              <div
                className="h-full rounded-full bg-sky-400 transition-[width] duration-200"
                style={{ width: `${percent}%` }}
              />
            </div>
            <span className="min-w-[2.25rem] text-right">{percent}%</span>
          </div>
        </div>
      </header>

      <main className="relative flex-1 overflow-hidden">
        <ReaderErrorBoundary onBack={onBack}>
          {loading ? (
            <ReaderChunkFallback label="Preparing reader…" />
          ) : permissionFolderName ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="max-w-md rounded-xl border border-sky-500/30 bg-slate-900 p-6">
                <FolderKey className="mx-auto h-8 w-8 text-sky-400" />
                <h2 className="mt-3 text-base font-semibold text-slate-100">
                  Folder access required
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  This linked book is read directly from{' '}
                  <strong className="font-medium text-slate-200">
                    {permissionFolderName}
                  </strong>{' '}
                  without copying it into browser storage. Grant read access to
                  continue reading.
                </p>
                {error && (
                  <p className="mt-2 text-xs text-amber-300">{error}</p>
                )}
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={grantingAccess}
                    onClick={() => void handleGrantFolderAccess()}
                    className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-60"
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
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Library
                  </button>
                </div>
              </div>
            </div>
          ) : error || !blob ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6">
                {fileMissing ? (
                  <FolderX className="mx-auto h-8 w-8 text-amber-400" />
                ) : (
                  <AlertTriangle className="mx-auto h-8 w-8 text-amber-400" />
                )}
                <h2 className="mt-3 text-base font-semibold text-slate-100">
                  {fileMissing ? 'Linked file not found' : 'Unable to open book'}
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  {error ?? 'Missing book data.'}
                </p>
                {fileMissing && (
                  <p className="mt-2 text-xs text-slate-500">
                    Return to the library and click Rescan on the mounted folder
                    to update your library index.
                  </p>
                )}
                <button
                  type="button"
                  onClick={onBack}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-sky-400"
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
                  searchOpen={searchOpen}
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
            className="absolute right-3 top-3 z-40 w-80 max-w-[calc(100%-1.5rem)] rounded-xl border border-slate-700 bg-slate-900/95 p-3.5 shadow-2xl backdrop-blur"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                <Compass className="h-3.5 w-3.5 text-sky-400" />
                Similar in Your Library
              </h2>
              <button
                type="button"
                onClick={() => setSimilarOpen(false)}
                className="rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                Close
              </button>
            </div>
            <ul className="space-y-2">
              {similarBooks.map((match) => (
                <li
                  key={match.book.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-100">
                        {match.book.title}
                      </p>
                      <p className="truncate text-[11px] text-slate-400">
                        {match.book.author}
                      </p>
                    </div>
                    <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-sky-300">
                      {Math.round(match.score * 100)}%
                    </span>
                  </div>
                  {match.sharedTerms.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {match.sharedTerms.map((term) => (
                        <span
                          key={term}
                          className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300"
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
                      className="mt-2 w-full rounded-md border border-sky-500/40 bg-sky-500/10 py-1 text-[11px] font-medium text-sky-200 transition-colors hover:bg-sky-500/20"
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

        {converterOpen && book.format === 'pdf' && blob && onImportConverted && (
          <Suspense fallback={null}>
            <ConverterModal
              preloadedBook={book}
              preloadedBlob={blob}
              onImportConverted={onImportConverted}
              onOpenBook={onOpenBook}
              onClose={() => setConverterOpen(false)}
            />
          </Suspense>
        )}

        {epubExportOpen && book.format === 'epub' && blob && (
          <Suspense fallback={null}>
            <EpubToPdfModal
              book={book}
              preloadedBlob={blob}
              onClose={() => setEpubExportOpen(false)}
            />
          </Suspense>
        )}

        {defineDraft && (
          <div
            role="dialog"
            aria-label="Define word and save to flashcards"
            className="fixed bottom-16 right-4 z-50 w-96 max-w-[calc(100%-2rem)] rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-4 shadow-2xl backdrop-blur"
          >
            <div className="mb-2.5 flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                    <GraduationCap className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span className="truncate">{defineDraft.word}</span>
                  </h2>
                  {defineDraft.ipa && (
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                      {defineDraft.ipa}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
                  {defineDraft.sourceBadge ? (
                    <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-medium text-emerald-200">
                      {defineDraft.sourceBadge}
                    </span>
                  ) : (
                    <span>{defineDraft.sourceLabel}</span>
                  )}
                  {defineDraft.inflectionNote && (
                    <span className="italic text-slate-300">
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
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {defineDraft.loading ? (
              <div className="flex items-center gap-2 py-4 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                <span>Looking up offline dictionary…</span>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {defineDraft.senses.length > 1 && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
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
                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-100'
                                : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            {sense.partOfSpeech && (
                              <span className="mr-1.5 font-mono text-[10px] text-sky-300">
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200 outline-none focus:border-emerald-500"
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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-100 outline-none focus:border-emerald-500"
                />
                {defineDraft.contextSentence && (
                  <p className="line-clamp-2 border-l-2 border-slate-700 pl-2 text-[11px] italic text-slate-400">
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
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!defineDraft.definition.trim() || savingVocab}
                    onClick={() => void handleSaveDefinedCard()}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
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
            className="pointer-events-none fixed bottom-16 left-1/2 z-50 -translate-x-1/2 rounded-full border border-sky-500/40 bg-slate-900/95 px-4 py-1.5 text-xs font-medium text-sky-100 shadow-xl backdrop-blur"
          >
            {toast}
          </div>
        )}
      </main>
    </div>
  )
}
