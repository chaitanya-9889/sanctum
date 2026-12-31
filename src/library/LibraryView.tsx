import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Database,
  FileOutput,
  Folder,
  FolderPlus,
  Globe,
  GraduationCap,
  HardDrive,
  ImagePlus,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react'
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import {
  SUPPORTED_EXTENSIONS,
  type BookFormat,
  type BookMetadataPatch,
  type BookRecord,
  type BookStatus,
  type FolderScanResult,
  type ImportResult,
  type MountedFolderRecord,
  type ReadingProgress,
  type ShelfRecord,
  type StorageStatus,
} from '../types/book'
import {
  collectAllTags,
  computeStatusCounts,
  DEFAULT_LIBRARY_FILTER_STATE,
  filterAndSortBooks,
  formatReadingTime,
  getEffectiveReadingMinutes,
  STATUS_LABELS,
  type LibraryFilterState,
  type LibrarySortOption,
  type ReadingTimeFilter,
  type StatusFilter,
} from './libraryFilters'
import { MetadataEditorModal } from './MetadataEditorModal'
import { sanitizeText } from '../security/sanitizer'

interface LibraryViewProps {
  books: BookRecord[]
  shelves: ShelfRecord[]
  mountedFolders: MountedFolderRecord[]
  folderSupported: boolean
  folderBusyId: string | null
  folderError: string | null
  progressMap: Map<string, ReadingProgress>
  storageStatus: StorageStatus | null
  importing: boolean
  importProgress: { current: number; total: number; fileName: string } | null
  lastImportResult: ImportResult | null
  refreshingCovers: boolean
  coverRefreshMessage: string | null
  onDismissCoverRefreshMessage: () => void
  onRefreshMissingCovers: () => Promise<void>
  onDismissImportResult: () => void
  onDismissFolderError: () => void
  onImportFiles: (files: FileList | File[]) => Promise<void>
  onMountFolder: () => Promise<void>
  onRescanFolder: (folderId: string) => Promise<void>
  onUnmountFolder: (folderId: string) => Promise<void>
  onCreateShelf: (name: string) => Promise<ShelfRecord>
  onDeleteShelf: (shelfId: string) => Promise<void>
  onUpdateBookMetadata: (
    bookId: string,
    patch: BookMetadataPatch,
  ) => Promise<void>
  onOpenGlobalSearch: () => void
  onOpenConverter: (pdfBook?: BookRecord) => void
  onOpenAnalytics: () => void
  onOpenBackup: () => void
  onOpenOpdsCatalogs: () => void
  onOpenVocabulary: () => void
  vocabDueCount: number
  onExportEpubToPdf: (epubBook: BookRecord) => void
  onOpenBook: (book: BookRecord) => void
  onDeleteBook: (book: BookRecord) => Promise<void>
}

const FORMAT_BADGE_STYLES: Record<BookFormat, string> = {
  epub: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  pdf: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  mobi: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  azw3: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  fb2: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  cbz: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
}

const COVER_GRADIENTS: Record<BookFormat, string> = {
  epub: 'from-slate-800 via-sky-950/70 to-slate-900',
  pdf: 'from-slate-800 via-rose-950/60 to-slate-900',
  mobi: 'from-slate-800 via-emerald-950/60 to-slate-900',
  azw3: 'from-slate-800 via-teal-950/60 to-slate-900',
  fb2: 'from-slate-800 via-indigo-950/60 to-slate-900',
  cbz: 'from-slate-800 via-amber-950/60 to-slate-900',
}

const STATUS_BADGE_STYLES: Record<BookStatus, string> = {
  reading: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  want_to_read: 'bg-slate-800/80 text-slate-300 border-slate-700',
  finished: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  paused: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
}

const STATUS_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'reading', label: 'Reading' },
  { id: 'want_to_read', label: 'Want to Read' },
  { id: 'finished', label: 'Finished' },
  { id: 'paused', label: 'Paused / DNF' },
]

function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024)
  if (mb < 0.1 && bytes > 0) return '<0.1 MB'
  return `${mb.toFixed(1)} MB`
}

function isFolderScanResult(
  result: ImportResult,
): result is FolderScanResult {
  return 'folder' in result && 'removedCount' in result
}

function ImportNotification({
  result,
  onDismiss,
}: {
  result: ImportResult
  onDismiss: () => void
}) {
  const totalSkipped =
    result.duplicates.length +
    result.drmSkipped.length +
    result.unsupported.length +
    result.errors.length

  const hasIssues =
    result.drmSkipped.length > 0 ||
    result.unsupported.length > 0 ||
    result.errors.length > 0

  const folderScan = isFolderScanResult(result) ? result : null
  const primaryMessage = folderScan
    ? `Scanned "${folderScan.folder.name}": ${folderScan.imported.length} linked${folderScan.removedCount > 0 ? `, ${folderScan.removedCount} pruned` : ''}`
    : result.imported.length > 0
      ? `Imported ${result.imported.length} book${result.imported.length === 1 ? '' : 's'}`
      : 'No new books imported'

  return (
    <div
      role="status"
      className={`rounded-xl border px-4 py-3 text-sm shadow-lg ${
        hasIssues
          ? 'border-amber-500/30 bg-amber-950/30 text-amber-100'
          : 'border-emerald-500/30 bg-emerald-950/30 text-emerald-100'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {hasIssues ? (
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <span className="font-medium">{primaryMessage}</span>
            {result.duplicates.length > 0 && (
              <span className="rounded bg-slate-800/80 px-2 py-0.5 text-xs text-slate-300">
                {result.duplicates.length} duplicate
                {result.duplicates.length === 1 ? '' : 's'} skipped
              </span>
            )}
            {result.drmSkipped.length > 0 && (
              <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs text-amber-200">
                {result.drmSkipped.length} DRM skipped
              </span>
            )}
            {result.unsupported.length > 0 && (
              <span className="rounded bg-slate-800/80 px-2 py-0.5 text-xs text-slate-300">
                {result.unsupported.length} unsupported
              </span>
            )}
            {result.errors.length > 0 && (
              <span className="rounded bg-red-500/20 px-2 py-0.5 text-xs text-red-200">
                {result.errors.length} failed
              </span>
            )}
          </div>

          {totalSkipped > 0 && (
            <ul className="space-y-0.5 pl-7 text-xs text-slate-300/90">
              {result.items
                .filter((item) => item.status !== 'imported')
                .slice(0, 6)
                .map((item, index) => (
                  <li key={`${item.status}-${item.fileName}-${index}`}>
                    <span className="font-medium text-slate-200">
                      {item.fileName}:
                    </span>{' '}
                    {item.message}
                  </li>
                ))}
              {totalSkipped > 6 && (
                <li className="text-slate-400">
                  +{totalSkipped - 6} more skipped items
                </li>
              )}
            </ul>
          )}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800/80 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}

export function LibraryView({
  books,
  shelves,
  mountedFolders,
  folderSupported,
  folderBusyId,
  folderError,
  progressMap,
  storageStatus,
  importing,
  importProgress,
  lastImportResult,
  refreshingCovers,
  coverRefreshMessage,
  onDismissCoverRefreshMessage,
  onRefreshMissingCovers,
  onDismissImportResult,
  onDismissFolderError,
  onImportFiles,
  onMountFolder,
  onRescanFolder,
  onUnmountFolder,
  onCreateShelf,
  onDeleteShelf,
  onUpdateBookMetadata,
  onOpenGlobalSearch,
  onOpenConverter,
  onOpenAnalytics,
  onOpenBackup,
  onOpenOpdsCatalogs,
  onOpenVocabulary,
  vocabDueCount,
  onExportEpubToPdf,
  onOpenBook,
  onDeleteBook,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const dragDepthRef = useRef(0)
  const [isDragging, setIsDragging] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmUnmountId, setConfirmUnmountId] = useState<string | null>(null)
  const [editingBook, setEditingBook] = useState<BookRecord | null>(null)
  const [showShelfCreator, setShowShelfCreator] = useState(false)
  const [shelfDraft, setShelfDraft] = useState('')
  const [filters, setFilters] = useState<LibraryFilterState>(
    DEFAULT_LIBRARY_FILTER_STATE,
  )

  const shelfNameMap = useMemo(
    () => new Map(shelves.map((shelf) => [shelf.id, shelf.name])),
    [shelves],
  )
  const statusCounts = useMemo(() => computeStatusCounts(books), [books])
  const allTags = useMemo(() => collectAllTags(books), [books])
  const missingEpubCoverCount = useMemo(
    () => books.filter((book) => book.format === 'epub' && !book.coverDataUrl).length,
    [books],
  )
  const visibleBooks = useMemo(
    () => filterAndSortBooks(books, progressMap, filters),
    [books, filters, progressMap],
  )

  const hasActiveFilters =
    filters.status !== 'all' ||
    filters.shelfId !== null ||
    filters.tag !== null ||
    filters.query.trim() !== '' ||
    filters.readingTime !== 'any'

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (files && files.length > 0) {
      void onImportFiles(files)
    }
    event.target.value = ''
  }

  const handleDragEnter = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (!event.dataTransfer.types.includes('Files')) return
    dragDepthRef.current += 1
    setIsDragging(true)
  }, [])

  const handleDragOver = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = 'copy'
  }, [])

  const handleDragLeave = useCallback((event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragging(false)
    }
  }, [])

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      event.stopPropagation()
      dragDepthRef.current = 0
      setIsDragging(false)
      const files = event.dataTransfer.files
      if (files && files.length > 0) {
        void onImportFiles(files)
      }
    },
    [onImportFiles],
  )

  const handleDeleteClick = async (book: BookRecord) => {
    if (confirmDeleteId !== book.id) {
      setConfirmDeleteId(book.id)
      return
    }
    setDeletingId(book.id)
    try {
      await onDeleteBook(book)
    } finally {
      setDeletingId(null)
      setConfirmDeleteId(null)
    }
  }

  const handleUnmountClick = async (folder: MountedFolderRecord) => {
    if (confirmUnmountId !== folder.id) {
      setConfirmUnmountId(folder.id)
      return
    }
    setConfirmUnmountId(null)
    await onUnmountFolder(folder.id)
  }

  const handleQuickCreateShelf = async () => {
    const cleaned = sanitizeText(shelfDraft)
    if (!cleaned) return
    const created = await onCreateShelf(cleaned)
    setFilters((prev) => ({ ...prev, shelfId: created.id }))
    setShelfDraft('')
    setShowShelfCreator(false)
  }

  const handleDeleteActiveShelf = async () => {
    if (!filters.shelfId) return
    const targetId = filters.shelfId
    await onDeleteShelf(targetId)
    setFilters((prev) => ({
      ...prev,
      shelfId: prev.shelfId === targetId ? null : prev.shelfId,
    }))
  }

  const backendLabel = storageStatus?.backend === 'opfs' ? 'OPFS' : 'IDB'
  const anyBusy = importing || folderBusyId !== null

  return (
    <div
      className="relative flex min-h-full flex-col bg-[#0b1120] text-slate-100"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={SUPPORTED_EXTENSIONS.join(',')}
        onChange={handleFileChange}
        className="hidden"
        aria-label="Import book files"
      />

      <header className="sticky top-0 z-10 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/favicon.svg"
              alt=""
              className="h-9 w-9 shrink-0 rounded-lg"
            />
            <div>
              <h1 className="text-lg font-semibold leading-tight tracking-tight text-slate-50">
                Sanctum
              </h1>
              <p className="text-xs text-slate-400">
                Offline Data Science &amp; Cybersecurity Library
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {storageStatus && (
              <div
                className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-300"
                title={`Storage backend: ${storageStatus.backend.toUpperCase()} | Persisted: ${storageStatus.persisted ? 'Yes' : 'No'} | Quota: ${formatMegabytes(storageStatus.quota)}`}
              >
                {storageStatus.backend === 'opfs' ? (
                  <HardDrive className="h-3.5 w-3.5 text-sky-400" />
                ) : (
                  <Database className="h-3.5 w-3.5 text-amber-400" />
                )}
                <span className="font-medium text-slate-200">
                  {backendLabel}
                </span>
                <span className="text-slate-600">•</span>
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck
                    className={`h-3.5 w-3.5 ${
                      storageStatus.persisted
                        ? 'text-emerald-400'
                        : 'text-slate-500'
                    }`}
                  />
                  <span>
                    {storageStatus.persisted ? 'Persisted' : 'Standard'}
                  </span>
                </span>
                <span className="text-slate-600">•</span>
                <span className="tabular-nums text-slate-400">
                  {formatMegabytes(storageStatus.usage)}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenGlobalSearch}
              title="Search across library metadata, highlights, notes, and indexed text (Ctrl+K)"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-slate-800"
            >
              <Search className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">Search Library</span>
              <kbd className="hidden rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] font-normal text-slate-400 md:inline">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={onOpenAnalytics}
              title="View local reading analytics, WPM, streak, and heatmap"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-slate-800"
            >
              <BarChart3 className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">Insights</span>
            </button>

            <button
              type="button"
              onClick={onOpenOpdsCatalogs}
              title="Browse public-domain OPDS 1.2 / 2.0 & Gutendex catalogs"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-slate-800"
            >
              <Globe className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">Catalogs (OPDS)</span>
            </button>

            <button
              type="button"
              onClick={onOpenVocabulary}
              title="Review SM-2 vocabulary flashcards and manage offline dictionary"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-emerald-500/50 hover:bg-slate-800"
            >
              <GraduationCap className="h-4 w-4 text-emerald-400" />
              <span className="hidden sm:inline">Study</span>
              {vocabDueCount > 0 && (
                <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-300">
                  {vocabDueCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenBackup}
              title="Export or restore encrypted .sanctum backup (PBKDF2 + AES-256-GCM)"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-emerald-500/50 hover:bg-slate-800"
            >
              <Lock className="h-4 w-4 text-emerald-400" />
              <span className="hidden sm:inline">Backup / Sync</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenConverter()}
              title="Convert PDF, Markdown, DOCX, or TXT files into reflowable EPUB 3 locally"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-slate-800"
            >
              <Sparkles className="h-4 w-4 text-sky-400" />
              <span className="hidden sm:inline">Convert</span>
            </button>

            <button
              type="button"
              disabled={!folderSupported || anyBusy}
              onClick={() => void onMountFolder()}
              title={
                folderSupported
                  ? 'Mount a local folder in read-only mode without copying books into browser storage'
                  : 'Local folder mounting requires a Chromium desktop browser with File System Access API support'
              }
              aria-label={
                folderSupported
                  ? 'Mount Folder'
                  : 'Mount Folder (unsupported — requires Chromium desktop browser)'
              }
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FolderPlus className="h-4 w-4 text-sky-400" />
              Mount Folder
            </button>

            <button
              type="button"
              disabled={anyBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-3.5 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              Import Books
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
        {anyBusy && importProgress && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl border border-sky-500/30 bg-sky-950/30 px-4 py-3 text-sm text-sky-100"
          >
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-400" />
            <span className="truncate">
              {importProgress.total > 0 ? (
                <>
                  Processing {importProgress.current} of {importProgress.total}:{' '}
                  <strong className="font-medium">
                    {importProgress.fileName}
                  </strong>
                </>
              ) : (
                importProgress.fileName || 'Working…'
              )}
            </span>
          </div>
        )}

        {folderError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-950/30 px-4 py-3 text-sm text-red-100"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{folderError}</span>
            </div>
            <button
              type="button"
              onClick={onDismissFolderError}
              aria-label="Dismiss folder error"
              className="rounded-md p-1 text-red-300/80 transition-colors hover:bg-red-900/50 hover:text-red-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {lastImportResult && (
          <ImportNotification
            result={lastImportResult}
            onDismiss={onDismissImportResult}
          />
        )}

        {coverRefreshMessage && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-950/30 px-4 py-2.5 text-sm text-sky-100"
          >
            <div className="flex items-center gap-2">
              <ImagePlus className="h-4 w-4 shrink-0 text-sky-400" />
              <span>{coverRefreshMessage}</span>
            </div>
            <button
              type="button"
              onClick={onDismissCoverRefreshMessage}
              aria-label="Dismiss cover scan notification"
              className="rounded-md p-1 text-sky-300/80 transition-colors hover:bg-sky-900/50 hover:text-sky-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {mountedFolders.length > 0 && (
          <section
            aria-label="Mounted local folders"
            className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3.5"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Folder className="h-3.5 w-3.5 text-sky-400" />
                Mounted Folders
              </h2>
              <span className="text-[11px] text-slate-500">
                Zero-copy read-only links — files remain on disk
              </span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {mountedFolders.map((folder) => {
                const isBusy = folderBusyId === folder.id
                const isConfirmingUnmount = confirmUnmountId === folder.id

                return (
                  <div
                    key={folder.id}
                    className="flex flex-wrap items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Folder className="h-4 w-4 text-sky-400" />
                      <span className="font-medium text-slate-100">
                        {folder.name}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 tabular-nums text-slate-400">
                        {folder.bookCount}{' '}
                        {folder.bookCount === 1 ? 'book' : 'books'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 border-l border-slate-800 pl-2.5">
                      <button
                        type="button"
                        disabled={anyBusy}
                        onClick={() => void onRescanFolder(folder.id)}
                        title="Rescan folder for new or removed books (also re-authorizes read access)"
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-300 transition-colors hover:bg-slate-800 hover:text-sky-300 disabled:opacity-40"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        Rescan
                      </button>

                      {isConfirmingUnmount ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmUnmountId(null)}
                            className="rounded px-2 py-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={anyBusy}
                            onClick={() => void handleUnmountClick(folder)}
                            title="Removes library entries only — your files on disk are never modified"
                            className="inline-flex items-center gap-1 rounded bg-red-500/20 px-2 py-1 font-medium text-red-300 transition-colors hover:bg-red-500/30 disabled:opacity-40"
                          >
                            <Unlink className="h-3 w-3" />
                            Confirm
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={anyBusy}
                          onClick={() => void handleUnmountClick(folder)}
                          title="Unmount folder (removes links from Sanctum only; keeps files on disk)"
                          className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-500 transition-colors hover:bg-red-500/15 hover:text-red-300 disabled:opacity-40"
                        >
                          <Unlink className="h-3 w-3" />
                          Unmount
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {books.length === 0 ? (
          <div className="flex flex-1 items-center justify-center py-16">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="group flex w-full max-w-xl flex-col items-center rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 px-8 py-14 text-center transition-colors hover:border-sky-500/60 hover:bg-slate-900/70"
            >
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-700/80 bg-slate-800/80 text-sky-400 transition-transform group-hover:scale-105">
                <BookOpen className="h-7 w-7" />
              </div>
              <h2 className="mt-5 text-lg font-semibold text-slate-100">
                Your local vault is empty
              </h2>
              <p className="mt-2 max-w-md text-sm text-slate-400">
                Drop e-books anywhere on this page, import files, or mount a
                local folder directly. Files are checked for DRM, deduplicated
                with SHA-256, and never leave your browser.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-1.5">
                {SUPPORTED_EXTENSIONS.map((ext) => (
                  <span
                    key={ext}
                    className="rounded border border-slate-700/80 bg-slate-950/60 px-2 py-0.5 font-mono text-[11px] uppercase text-slate-400"
                  >
                    {ext.slice(1)}
                  </span>
                ))}
              </div>
            </button>
          </div>
        ) : (
          <section aria-label="Library books" className="space-y-4">
            <div className="space-y-3 rounded-xl border border-slate-800/80 bg-slate-900/45 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap gap-1.5" role="tablist">
                  {STATUS_TABS.map((tab) => {
                    const active = filters.status === tab.id
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() =>
                          setFilters((prev) => ({ ...prev, status: tab.id }))
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                            : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className="tabular-nums text-[10px] opacity-75">
                          {statusCounts[tab.id]}
                        </span>
                      </button>
                    )
                  })}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="search"
                    value={filters.query}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, query: e.target.value }))
                    }
                    placeholder="Filter title, author, series, tag…"
                    aria-label="Filter library"
                    className="w-full rounded-lg border border-slate-700/90 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    <select
                      aria-label="Filter by shelf"
                      value={filters.shelfId ?? ''}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          shelfId: e.target.value || null,
                        }))
                      }
                      className="rounded-lg border border-slate-700/90 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500"
                    >
                      <option value="">All Shelves</option>
                      {shelves.map((shelf) => (
                        <option key={shelf.id} value={shelf.id}>
                          {shelf.name}
                        </option>
                      ))}
                    </select>

                    {filters.shelfId && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteActiveShelf()}
                        title="Delete selected shelf (books remain in library)"
                        aria-label="Delete selected shelf"
                        className="rounded-lg border border-slate-700/90 bg-slate-950 p-1.5 text-slate-400 transition-colors hover:border-red-500/40 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {showShelfCreator ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={shelfDraft}
                          onChange={(e) => setShelfDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void handleQuickCreateShelf()
                            } else if (e.key === 'Escape') {
                              setShowShelfCreator(false)
                            }
                          }}
                          placeholder="Shelf name…"
                          autoFocus
                          className="w-28 rounded-lg border border-sky-500/60 bg-slate-950 px-2 py-1 text-xs text-slate-100 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleQuickCreateShelf()}
                          className="rounded-lg bg-sky-500 px-2 py-1 text-xs font-medium text-slate-950 hover:bg-sky-400"
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowShelfCreator(false)}
                          aria-label="Cancel new shelf"
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowShelfCreator(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700/90 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300 transition-colors hover:border-sky-500/50 hover:text-sky-300"
                      >
                        <Plus className="h-3 w-3" />
                        New Shelf
                      </button>
                    )}
                  </div>

                  <select
                    aria-label="Filter by reading time"
                    value={filters.readingTime}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        readingTime: e.target.value as ReadingTimeFilter,
                      }))
                    }
                    className="rounded-lg border border-slate-700/90 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500"
                  >
                    <option value="any">Any length</option>
                    <option value="quick">Quick (&lt; 2h)</option>
                    <option value="medium">Medium (2–6h)</option>
                    <option value="long">Long (6h+)</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  {missingEpubCoverCount > 0 && (
                    <button
                      type="button"
                      disabled={refreshingCovers || anyBusy}
                      onClick={() => void onRefreshMissingCovers()}
                      title={`Scan ${missingEpubCoverCount} EPUB book${missingEpubCoverCount === 1 ? '' : 's'} missing covers`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300 transition-colors hover:border-sky-500/50 hover:text-sky-300 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {refreshingCovers ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />
                      ) : (
                        <ImagePlus className="h-3.5 w-3.5 text-sky-400" />
                      )}
                      <span>Find Missing Covers</span>
                    </button>
                  )}

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({
                          ...DEFAULT_LIBRARY_FILTER_STATE,
                          sort: prev.sort,
                        }))
                      }
                      className="text-xs text-sky-400 hover:text-sky-300"
                    >
                      Clear filters
                    </button>
                  )}

                  <select
                    aria-label="Sort books"
                    value={filters.sort}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        sort: e.target.value as LibrarySortOption,
                      }))
                    }
                    className="rounded-lg border border-slate-700/90 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-500"
                  >
                    <option value="recently_opened">Recently Opened</option>
                    <option value="recently_added">Recently Added</option>
                    <option value="title_asc">Title (A–Z)</option>
                    <option value="author_asc">Author (A–Z)</option>
                    <option value="progress_desc">Progress</option>
                    <option value="reading_time_asc">Reading Time</option>
                    <option value="series_order">Series Order</option>
                  </select>
                </div>
              </div>

              {allTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800/70 pt-2.5">
                  <span className="mr-1 text-[11px] uppercase tracking-wider text-slate-500">
                    Tags:
                  </span>
                  {allTags.map((tag) => {
                    const active = filters.tag === tag
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setFilters((prev) => ({
                            ...prev,
                            tag: prev.tag === tag ? null : tag,
                          }))
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                          active
                            ? 'border-sky-500/50 bg-sky-500/20 text-sky-200'
                            : 'border-slate-700/80 bg-slate-950/60 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                        }`}
                      >
                        #{tag}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {visibleBooks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/30 px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-300">
                  No books match your active filters.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((prev) => ({
                      ...DEFAULT_LIBRARY_FILTER_STATE,
                      sort: prev.sort,
                    }))
                  }
                  className="mt-3 text-xs font-medium text-sky-400 hover:text-sky-300"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {visibleBooks.map((book) => {
                  const progress = progressMap.get(book.id)
                  const percent = Math.round(
                    Math.min(1, Math.max(0, progress?.fraction ?? 0)) * 100,
                  )
                  const isLinked = book.storageType === 'folder'
                  const isConfirming = confirmDeleteId === book.id
                  const isDeleting = deletingId === book.id
                  const readMinutes = getEffectiveReadingMinutes(book)
                  const bookShelfNames = (book.shelves ?? [])
                    .map((id) => shelfNameMap.get(id))
                    .filter((name): name is string => Boolean(name))

                  return (
                    <article
                      key={book.id}
                      className="group relative flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 transition-all hover:border-slate-700 hover:bg-slate-900"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null)
                          onOpenBook(book)
                        }}
                        className="flex flex-1 flex-col text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden bg-slate-950">
                          {book.coverDataUrl ? (
                            <img
                              src={book.coverDataUrl}
                              alt={`${book.title} cover`}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                              loading="lazy"
                            />
                          ) : (
                            <div
                              className={`flex h-full w-full flex-col justify-between bg-gradient-to-br p-4 ${COVER_GRADIENTS[book.format]}`}
                            >
                              <span className="font-mono text-[10px] uppercase tracking-widest text-slate-400">
                                {book.format}
                              </span>
                              <div className="space-y-1.5">
                                <p className="line-clamp-4 text-sm font-semibold leading-snug text-slate-100">
                                  {book.title}
                                </p>
                                <p className="line-clamp-2 text-xs text-slate-400">
                                  {book.author}
                                </p>
                              </div>
                              <div className="h-px w-8 bg-sky-400/50" />
                            </div>
                          )}

                          <span
                            className={`absolute left-2 top-2 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide backdrop-blur ${FORMAT_BADGE_STYLES[book.format]}`}
                          >
                            {book.format}
                          </span>

                          {isLinked && (
                            <span
                              title={`Zero-copy link from mounted folder${book.relativePath ? `: ${book.relativePath}` : ''}`}
                              className="absolute right-2 top-2 inline-flex items-center gap-1 rounded border border-slate-500/40 bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-medium text-sky-200 backdrop-blur"
                            >
                              <Folder className="h-2.5 w-2.5 text-sky-400" />
                              Linked
                            </span>
                          )}

                          {book.seriesName && (
                            <span className="absolute bottom-2 left-2 max-w-[90%] truncate rounded border border-slate-600/50 bg-slate-950/85 px-1.5 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur">
                              {book.seriesName}
                              {book.seriesIndex !== undefined
                                ? ` #${book.seriesIndex}`
                                : ''}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                          <div className="space-y-1.5">
                            <div>
                              <h3 className="line-clamp-2 text-sm font-medium leading-snug text-slate-100 group-hover:text-sky-300">
                                {book.title}
                              </h3>
                              <p className="mt-0.5 line-clamp-1 text-xs text-slate-400">
                                {book.author}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${STATUS_BADGE_STYLES[book.status]}`}
                              >
                                {STATUS_LABELS[book.status]}
                              </span>
                              {readMinutes !== undefined && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] tabular-nums text-slate-400">
                                  <Clock className="h-2.5 w-2.5" />
                                  {formatReadingTime(readMinutes)}
                                </span>
                              )}
                            </div>

                            {(bookShelfNames.length > 0 ||
                              (book.tags?.length ?? 0) > 0) && (
                              <div className="flex flex-wrap gap-1">
                                {bookShelfNames.slice(0, 2).map((name) => (
                                  <span
                                    key={name}
                                    className="max-w-full truncate rounded bg-sky-500/10 px-1.5 py-0.5 text-[10px] text-sky-300"
                                  >
                                    {name}
                                  </span>
                                ))}
                                {(book.tags ?? []).slice(0, 2).map((tag) => (
                                  <span
                                    key={tag}
                                    className="max-w-full truncate rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400"
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="space-y-1">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="h-full rounded-full bg-sky-400 transition-[width] duration-200"
                                style={{ width: `${percent}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-500">
                              <span>{percent}% read</span>
                              <span>{formatMegabytes(book.fileSize)}</span>
                            </div>
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center justify-between gap-1 border-t border-slate-800/80 px-2 py-1.5">
                        {isConfirming ? (
                          <div className="flex w-full items-center justify-between gap-1">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded px-2 py-1 text-[11px] text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDeleteClick(book)}
                              title={
                                isLinked
                                  ? 'Removes library entry only — keeps file on disk'
                                  : 'Deletes stored copy and reading progress'
                              }
                              className="inline-flex items-center gap-1 rounded bg-red-500/20 px-2 py-1 text-[11px] font-medium text-red-300 transition-colors hover:bg-red-500/30 disabled:opacity-50"
                            >
                              {isDeleting ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : isLinked ? (
                                <Unlink className="h-3 w-3" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                              {isLinked ? 'Remove link' : 'Confirm'}
                            </button>
                          </div>
                        ) : (
                          <>
                            <select
                              aria-label={`Change status for ${book.title}`}
                              value={book.status}
                              onChange={(e) =>
                                void onUpdateBookMetadata(book.id, {
                                  status: e.target.value as BookStatus,
                                })
                              }
                              className="max-w-[92px] truncate rounded border border-slate-800 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-300 outline-none focus:border-sky-500"
                            >
                              {(
                                Object.entries(STATUS_LABELS) as Array<
                                  [BookStatus, string]
                                >
                              ).map(([value, label]) => (
                                <option key={value} value={value}>
                                  {label}
                                </option>
                              ))}
                            </select>

                            <div className="flex items-center gap-0.5">
                              {book.format === 'pdf' && (
                                <button
                                  type="button"
                                  onClick={() => onOpenConverter(book)}
                                  aria-label={`Convert ${book.title} to EPUB`}
                                  title="Convert PDF to reflowable EPUB 3"
                                  className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-sky-300"
                                >
                                  <Sparkles className="h-3.5 w-3.5" />
                                </button>
                              )}

                              {book.format === 'epub' && (
                                <button
                                  type="button"
                                  onClick={() => onExportEpubToPdf(book)}
                                  aria-label={`Export ${book.title} as PDF`}
                                  title="Export print-ready PDF"
                                  className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-sky-300"
                                >
                                  <FileOutput className="h-3.5 w-3.5" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => setEditingBook(book)}
                                aria-label={`Edit metadata for ${book.title}`}
                                title="Edit metadata & cover"
                                className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-sky-300"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleDeleteClick(book)}
                                aria-label={
                                  isLinked
                                    ? `Remove ${book.title} from library (keeps file on disk)`
                                    : `Delete ${book.title}`
                                }
                                title={
                                  isLinked
                                    ? 'Unlink from library (keeps file on disk)'
                                    : 'Delete book copy and progress'
                                }
                                className="rounded p-1 text-slate-500 transition-colors hover:bg-red-500/15 hover:text-red-300"
                              >
                                {isLinked ? (
                                  <Unlink className="h-3.5 w-3.5" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {editingBook && (
        <MetadataEditorModal
          book={editingBook}
          allBooks={books}
          shelves={shelves}
          onCreateShelf={onCreateShelf}
          onSave={onUpdateBookMetadata}
          onOpenBook={onOpenBook}
          onClose={() => setEditingBook(null)}
        />
      )}

      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-6 backdrop-blur-sm">
          <div className="flex w-full max-w-lg flex-col items-center rounded-2xl border-2 border-dashed border-sky-400 bg-slate-900/90 px-8 py-14 text-center shadow-2xl">
            <Upload className="h-10 w-10 text-sky-400" />
            <h2 className="mt-4 text-lg font-semibold text-slate-50">
              Drop books to import into Sanctum
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              Supports EPUB, PDF, MOBI, AZW3, FB2, and CBZ — stored locally
              offline.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
