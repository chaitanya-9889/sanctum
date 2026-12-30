import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FolderKey,
  FolderX,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react'
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react'
import {
  getProgress,
  getReaderPreferences,
  saveReaderPreferences,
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
  type BookRecord,
  type ReaderPreferences,
  type ReadingProgress,
} from '../types/book'
import { ReaderSettingsDrawer } from './ReaderSettingsDrawer'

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
  onBookUpdated: (book: BookRecord) => void
  onBack: () => void
}

export function ReaderShell({ book, onBookUpdated, onBack }: ReaderShellProps) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [initialProgress, setInitialProgress] = useState<
    ReadingProgress | undefined
  >(undefined)
  const [preferences, setPreferences] = useState<ReaderPreferences>(
    DEFAULT_READER_PREFERENCES,
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [progressFraction, setProgressFraction] = useState(0)
  const [progressLabel, setProgressLabel] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [permissionFolderName, setPermissionFolderName] = useState<
    string | null
  >(null)
  const [fileMissing, setFileMissing] = useState(false)
  const [grantingAccess, setGrantingAccess] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const bookRef = useRef(book)

  useEffect(() => {
    bookRef.current = book
  }, [book])

  const applyLoadedBook = useCallback(
    (storedBlob: Blob, progress: ReadingProgress | undefined) => {
      void updateBookLastOpened(book.id).catch(() => undefined)
      setBlob(storedBlob)
      setInitialProgress(progress)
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
        const [storedBlob, progress, savedPrefs] = await Promise.all([
          isLinked
            ? readMountedBookFile(currentBook)
            : binaryStorage.read(currentBook.id),
          getProgress(currentBook.id),
          getReaderPreferences(),
        ])
        if (cancelled) return

        setPreferences(savedPrefs)

        if (!storedBlob) {
          setError(
            'Book binary could not be found in local storage. Try re-importing the file.',
          )
          setLoading(false)
          return
        }

        applyLoadedBook(storedBlob, progress)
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
      const [file, progress] = await Promise.all([
        readMountedBookFile(book, { requestPermission: true }),
        getProgress(book.id),
      ])
      applyLoadedBook(file, progress)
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

  const handleProgressChange = useCallback(
    (fraction: number, label: string) => {
      setProgressFraction(fraction)
      setProgressLabel(label)
    },
    [],
  )

  const percent = Math.round(Math.min(1, Math.max(0, progressFraction)) * 100)
  const isFinished = book.status === 'finished'

  return (
    <div className="flex h-full w-full flex-col bg-[#0b1120] text-slate-100">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800"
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

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            disabled={updatingStatus}
            onClick={() => void handleToggleFinished()}
            title={
              isFinished ? 'Mark as currently reading' : 'Mark book as finished'
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              isFinished
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600 hover:bg-slate-800'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">
              {isFinished ? 'Finished' : 'Mark Finished'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((open) => !open)}
            aria-label="Reader display settings"
            aria-expanded={settingsOpen}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
              settingsOpen
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Aa</span>
          </button>

          <span className="hidden rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-300 sm:inline-block">
            {book.format}
          </span>

          <div
            className="flex items-center gap-2 text-xs tabular-nums text-slate-300"
            title={progressLabel || `${percent}% complete`}
          >
            <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-slate-800 lg:block">
              <div
                className="h-full rounded-full bg-sky-400 transition-[width] duration-200"
                style={{ width: `${percent}%` }}
              />
            </div>
            <span className="min-w-[2.5rem] text-right">{percent}%</span>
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
                  book={book}
                  blob={blob}
                  pdfTheme={preferences.pdfTheme}
                  onPdfThemeChange={(nextPdfTheme) =>
                    handlePreferencesChange({
                      ...preferences,
                      pdfTheme: nextPdfTheme,
                    })
                  }
                  initialProgress={initialProgress}
                  onProgressChange={handleProgressChange}
                />
              ) : (
                <EpubReader
                  book={book}
                  blob={blob}
                  preferences={preferences}
                  initialProgress={initialProgress}
                  onProgressChange={handleProgressChange}
                />
              )}
            </Suspense>
          )}
        </ReaderErrorBoundary>

        {settingsOpen && !loading && !error && !permissionFolderName && (
          <ReaderSettingsDrawer
            format={book.format}
            preferences={preferences}
            onChange={handlePreferencesChange}
            onClose={() => setSettingsOpen(false)}
          />
        )}
      </main>
    </div>
  )
}
