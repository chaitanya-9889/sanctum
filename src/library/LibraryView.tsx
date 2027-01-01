import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  Folder,
  FolderPlus,
  Globe,
  GraduationCap,
  HardDrive,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import { sanitizeText } from '../security/sanitizer'
import { getSetting, setSetting } from '../storage/db'
import {
  SUPPORTED_EXTENSIONS,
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
  groupBooksBySeries,
  STATUS_LABELS,
  type LibraryFilterState,
  type LibrarySortOption,
  type ReadingTimeFilter,
  type StatusFilter,
} from './libraryFilters'
import { useAppTheme } from '../theme/appThemes'
import { ThemeBar } from '../theme/ThemeSwitcher'
import {
  EmberCardRibbon,
  ThemeBrandLogo,
  ThemeEmptyIllustration,
  ThemeFallbackCover,
  ThemeHeaderAmbient,
  ThemeLibraryBackdrop,
  ThemeReadingProgress,
} from './ThemeMotifs'
import { ManageSeriesModal } from './ManageSeriesModal'
import { MetadataEditorModal } from './MetadataEditorModal'
import { normalizeAuthorName, splitTitleSubtitle } from './metadataNormalize'

const GROUP_BY_SERIES_KEY = 'libraryGroupBySeries'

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
  onBatchUpdateBookMetadata: (
    updates: Array<{ bookId: string; patch: BookMetadataPatch }>,
  ) => Promise<void>
  onTrySampleBook: () => Promise<void>
  onOpenGlobalSearch: () => void
  onOpenAnalytics: () => void
  onOpenBackup: () => void
  onOpenOpdsCatalogs: () => void
  onOpenVocabulary: () => void
  vocabDueCount: number
  onOpenBook: (book: BookRecord) => void
  onDeleteBook: (book: BookRecord) => Promise<void>
}

const STATUS_BADGE_STYLES: Record<BookStatus, string> = {
  reading: 'bg-forest-accent/15 text-forest-accent border-forest-accent/30',
  want_to_read: 'bg-forest-elevated/80 text-forest-muted border-forest-border',
  finished: 'bg-status-ok-bg text-status-ok border-status-ok-border',
  paused: 'bg-status-warn-bg text-status-warn border-status-warn-border',
}

const STATUS_TABS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'reading', label: 'Reading' },
  { id: 'want_to_read', label: 'Want to Read' },
  { id: 'finished', label: 'Finished' },
  { id: 'paused', label: 'Paused' },
]

const TOAST_AUTO_DISMISS_MS = 4500

interface FloatingMenuPosition {
  left: number
  width: number
  top?: number
  bottom?: number
  maxHeight: number
}

function computeCardMenuPosition(rect: DOMRect): FloatingMenuPosition {
  const margin = 12
  const gap = 6
  const vw = window.innerWidth
  const vh = window.innerHeight
  const width = Math.min(224, Math.max(160, vw - margin * 2))
  const left = Math.max(
    margin,
    Math.min(rect.right - width, vw - width - margin),
  )
  const spaceAbove = Math.max(0, rect.top - margin - gap)
  const spaceBelow = Math.max(0, vh - rect.bottom - margin - gap)
  const estimatedHeight = 360
  const maxAllowedHeight = Math.max(140, vh - margin * 2)
  const openAbove = spaceAbove >= estimatedHeight || spaceAbove > spaceBelow

  if (openAbove) {
    return {
      left,
      width,
      bottom: Math.max(margin, vh - rect.top + gap),
      maxHeight: Math.min(Math.max(140, spaceAbove), maxAllowedHeight),
    }
  }
  return {
    left,
    width,
    top: Math.max(margin, rect.bottom + gap),
    maxHeight: Math.min(Math.max(140, spaceBelow), maxAllowedHeight),
  }
}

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

function ImportToast({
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

  const hasErrors = result.errors.length > 0

  return (
    <div
      role="status"
      className={`fixed bottom-4 left-1/2 z-50 flex w-[min(92vw,30rem)] -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-l-[3px] py-1.5 pl-4 pr-1.5 text-sm shadow-xl backdrop-blur ${
        hasErrors
          ? 'border-status-danger-border border-l-status-danger bg-forest-surface/95 text-forest-text'
          : hasIssues
            ? 'border-status-warn-border border-l-status-warn bg-forest-surface/95 text-forest-text'
            : 'border-forest-border border-l-forest-accent bg-forest-surface/95 text-forest-text'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {hasErrors ? (
          <ShieldAlert className="h-4 w-4 shrink-0 text-status-danger" />
        ) : hasIssues ? (
          <ShieldAlert className="h-4 w-4 shrink-0 text-status-warn" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-forest-accent" />
        )}
        <div className="min-w-0 flex-1 space-y-0.5 leading-snug">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-medium text-forest-text">
              {primaryMessage}
            </span>
            {result.duplicates.length > 0 && (
              <span className="rounded bg-forest-elevated px-1.5 py-0.5 text-[11px] text-forest-muted">
                {result.duplicates.length} duplicate
                {result.duplicates.length === 1 ? '' : 's'}
              </span>
            )}
            {result.drmSkipped.length > 0 && (
              <span className="rounded bg-status-warn-bg px-1.5 py-0.5 text-[11px] text-status-warn">
                {result.drmSkipped.length} DRM skipped
              </span>
            )}
            {result.errors.length > 0 && (
              <span className="rounded bg-status-danger-bg px-1.5 py-0.5 text-[11px] text-status-danger">
                {result.errors.length} failed
              </span>
            )}
          </div>

          {totalSkipped > 0 && hasIssues && (
            <p className="truncate text-xs leading-snug text-forest-muted">
              {result.items
                .filter((item) => item.status !== 'imported')
                .slice(0, 2)
                .map((item) => `${item.fileName}: ${item.message}`)
                .join(' · ')}
            </p>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
      >
        <X className="h-4 w-4" />
      </button>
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
  onBatchUpdateBookMetadata,
  onTrySampleBook,
  onOpenGlobalSearch,
  onOpenAnalytics,
  onOpenBackup,
  onOpenOpdsCatalogs,
  onOpenVocabulary,
  vocabDueCount,
  onOpenBook,
  onDeleteBook,
}: LibraryViewProps) {
  const { themeId, theme } = useAppTheme()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const moreMenuRef = useRef<HTMLDivElement | null>(null)
  const storagePopoverRef = useRef<HTMLDivElement | null>(null)
  const statusTabsRef = useRef<HTMLDivElement | null>(null)
  const dragDepthRef = useRef(0)

  const [statusScrollState, setStatusScrollState] = useState({
    canScrollLeft: false,
    canScrollRight: false,
    isScrollable: false,
  })

  const [isDragging, setIsDragging] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [storageOpen, setStorageOpen] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null)
  const [cardMenuPos, setCardMenuPos] = useState<FloatingMenuPosition | null>(
    null,
  )
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmUnmountId, setConfirmUnmountId] = useState<string | null>(null)
  const [editingBook, setEditingBook] = useState<BookRecord | null>(null)
  const [manageSeriesState, setManageSeriesState] = useState<{
    seriesName?: string
    bookId?: string
  } | null>(null)
  const [groupBySeries, setGroupBySeries] = useState(false)
  const [collapsedSeries, setCollapsedSeries] = useState<Set<string>>(
    () => new Set(),
  )
  const [showShelfCreator, setShowShelfCreator] = useState(false)
  const [shelfDraft, setShelfDraft] = useState('')
  const [filters, setFilters] = useState<LibraryFilterState>(
    DEFAULT_LIBRARY_FILTER_STATE,
  )

  const updateStatusScrollState = useCallback(() => {
    const el = statusTabsRef.current
    if (!el) return
    const isScrollable = el.scrollWidth > el.clientWidth + 2
    const canScrollLeft = isScrollable && el.scrollLeft > 2
    const canScrollRight =
      isScrollable && el.scrollLeft + el.clientWidth < el.scrollWidth - 2
    setStatusScrollState((prev) =>
      prev.canScrollLeft === canScrollLeft &&
      prev.canScrollRight === canScrollRight &&
      prev.isScrollable === isScrollable
        ? prev
        : { canScrollLeft, canScrollRight, isScrollable },
    )
  }, [])

  useEffect(() => {
    if (books.length === 0) return
    const el = statusTabsRef.current
    if (!el) return
    updateStatusScrollState()
    el.addEventListener('scroll', updateStatusScrollState, { passive: true })
    window.addEventListener('resize', updateStatusScrollState)
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => updateStatusScrollState())
        : null
    observer?.observe(el)
    return () => {
      el.removeEventListener('scroll', updateStatusScrollState)
      window.removeEventListener('resize', updateStatusScrollState)
      observer?.disconnect()
    }
  }, [books.length, updateStatusScrollState])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const saved = await getSetting<boolean>(GROUP_BY_SERIES_KEY).catch(
        () => false,
      )
      if (!cancelled && typeof saved === 'boolean') {
        setGroupBySeries(saved)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const toggleGroupBySeries = () => {
    setGroupBySeries((prev) => {
      const next = !prev
      void setSetting(GROUP_BY_SERIES_KEY, next).catch(() => undefined)
      return next
    })
  }

  // Auto-dismiss import result toast after ~4.5s
  useEffect(() => {
    if (!lastImportResult) return
    const timer = window.setTimeout(() => {
      onDismissImportResult()
    }, TOAST_AUTO_DISMISS_MS)
    return () => window.clearTimeout(timer)
  }, [lastImportResult, onDismissImportResult])

  // Auto-dismiss cover refresh toast after ~4.5s
  useEffect(() => {
    if (!coverRefreshMessage) return
    const timer = window.setTimeout(() => {
      onDismissCoverRefreshMessage()
    }, TOAST_AUTO_DISMISS_MS)
    return () => window.clearTimeout(timer)
  }, [coverRefreshMessage, onDismissCoverRefreshMessage])

  // Close menus/popovers on Escape or outside pointer click
  useEffect(() => {
    if (!moreOpen && !storageOpen && !openCardMenuId) return

    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMoreOpen(false)
        setStorageOpen(false)
        setOpenCardMenuId(null)
        setCardMenuPos(null)
        setConfirmDeleteId(null)
      }
    }

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (!target) return
      if (
        moreOpen &&
        moreMenuRef.current &&
        !moreMenuRef.current.contains(target)
      ) {
        setMoreOpen(false)
      }
      if (
        storageOpen &&
        storagePopoverRef.current &&
        !storagePopoverRef.current.contains(target)
      ) {
        setStorageOpen(false)
      }
      if (openCardMenuId) {
        const el = target instanceof Element ? target : target.parentElement
        if (!el?.closest('[data-card-menu-root]')) {
          setOpenCardMenuId(null)
          setCardMenuPos(null)
          setConfirmDeleteId(null)
        }
      }
    }

    const onScrollOrResize = (event: Event) => {
      if (!openCardMenuId) return
      if (
        event.type === 'scroll' &&
        event.target instanceof Element &&
        event.target.closest('[data-card-floating-menu]')
      ) {
        return
      }
      setOpenCardMenuId(null)
      setCardMenuPos(null)
      setConfirmDeleteId(null)
    }

    window.addEventListener('keydown', onKeydown)
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('scroll', onScrollOrResize, {
      passive: true,
      capture: true,
    })
    window.addEventListener('resize', onScrollOrResize)
    return () => {
      window.removeEventListener('keydown', onKeydown)
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [moreOpen, openCardMenuId, storageOpen])

  const shelfNameMap = useMemo(
    () => new Map(shelves.map((shelf) => [shelf.id, shelf.name])),
    [shelves],
  )
  const statusCounts = useMemo(() => computeStatusCounts(books), [books])
  const allTags = useMemo(() => collectAllTags(books), [books])
  const missingEpubCoverCount = useMemo(
    () =>
      books.filter((book) => book.format === 'epub' && !book.coverDataUrl)
        .length,
    [books],
  )
  const visibleBooks = useMemo(
    () => filterAndSortBooks(books, progressMap, filters),
    [books, filters, progressMap],
  )
  const groupedBooks = useMemo(
    () => (groupBySeries ? groupBooksBySeries(visibleBooks) : null),
    [groupBySeries, visibleBooks],
  )

  const activeFilterCount =
    (filters.shelfId !== null ? 1 : 0) +
    (filters.tag !== null ? 1 : 0) +
    (filters.readingTime !== 'any' ? 1 : 0) +
    (filters.sort !== DEFAULT_LIBRARY_FILTER_STATE.sort ? 1 : 0) +
    (groupBySeries ? 1 : 0)

  const hasActiveFilters =
    filters.status !== 'all' ||
    filters.query.trim() !== '' ||
    activeFilterCount > 0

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
      setOpenCardMenuId(null)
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

  const engineLabel =
    storageStatus?.backend === 'opfs' ? 'OPFS' : 'IndexedDB'
  const anyBusy = importing || folderBusyId !== null

  return (
    <div
      className="relative flex min-h-full flex-col overflow-x-hidden bg-forest-bg text-forest-text"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <ThemeLibraryBackdrop
        themeId={themeId}
        hasFiltersRow={books.length > 0}
      />

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={SUPPORTED_EXTENSIONS.join(',')}
        onChange={handleFileChange}
        className="hidden"
        aria-label="Import book files"
      />

      <header className="sticky top-0 z-20 border-b border-forest-border/80 bg-forest-bg/95 backdrop-blur">
        <ThemeHeaderAmbient themeId={themeId} />
        <div className="relative z-10 mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <ThemeBrandLogo themeId={themeId} className="h-8 w-8 sm:h-9 sm:w-9" />
            <div className="min-w-0">
              <h1 className="truncate text-[15px] font-semibold leading-tight tracking-tight text-forest-text sm:text-lg">
                Sanctum
              </h1>
              <p className="truncate text-[11px] text-forest-muted sm:text-xs">
                {theme.tagline}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {storageStatus && (
              <div ref={storagePopoverRef} className="relative hidden lg:block">
                <button
                  type="button"
                  onClick={() => setStorageOpen((open) => !open)}
                  aria-expanded={storageOpen}
                  aria-haspopup="dialog"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-forest-border bg-forest-surface/90 px-3 text-xs font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated"
                >
                  <ShieldCheck
                    className={`h-3.5 w-3.5 ${
                      storageStatus.persisted
                        ? 'text-status-ok'
                        : 'text-forest-accent'
                    }`}
                  />
                  <span>Saved on this device</span>
                </button>

                {storageOpen && (
                  <div
                    role="dialog"
                    aria-label="Storage details"
                    className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-forest-border bg-forest-surface p-3.5 text-xs shadow-2xl"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2">
                      <span className="font-semibold text-forest-text">
                        Local Vault Storage
                      </span>
                      <button
                        type="button"
                        onClick={() => setStorageOpen(false)}
                        aria-label="Close storage details"
                        className="rounded p-1 text-forest-muted hover:bg-forest-elevated hover:text-forest-text"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <dl className="space-y-1.5 border-t border-forest-border pt-2 text-[11px]">
                      <div className="flex items-center justify-between">
                        <dt className="inline-flex items-center gap-1.5 text-forest-muted">
                          {storageStatus.backend === 'opfs' ? (
                            <HardDrive className="h-3.5 w-3.5 text-forest-accent" />
                          ) : (
                            <Database className="h-3.5 w-3.5 text-status-warn" />
                          )}
                          Engine
                        </dt>
                        <dd className="font-medium text-forest-text">
                          {engineLabel}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-forest-muted">Persistence</dt>
                        <dd
                          className={
                            storageStatus.persisted
                              ? 'font-medium text-status-ok'
                              : 'font-medium text-forest-text'
                          }
                        >
                          {storageStatus.persisted ? 'Persisted' : 'Standard'}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-forest-muted">Used</dt>
                        <dd className="tabular-nums text-forest-text">
                          {formatMegabytes(storageStatus.usage)}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between">
                        <dt className="text-forest-muted">Quota</dt>
                        <dd className="tabular-nums text-forest-muted">
                          {formatMegabytes(storageStatus.quota)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenGlobalSearch}
              title="Search across library metadata, highlights, notes, and indexed text (Ctrl+K)"
              aria-label="Search library"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border border-forest-border bg-forest-surface px-2.5 text-sm font-medium text-forest-text transition-colors hover:border-forest-accent/50 hover:bg-forest-elevated sm:px-3"
            >
              <Search className="h-4 w-4 text-forest-accent" />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden rounded border border-forest-border bg-forest-bg px-1.5 py-0.5 text-[10px] font-normal text-forest-muted xl:inline">
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              disabled={anyBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-forest-accent px-2.5 text-xs font-medium text-forest-on-accent transition-colors hover:bg-forest-accent-hover disabled:cursor-not-allowed disabled:opacity-60 sm:gap-1.5 sm:px-3.5 sm:text-sm"
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              <span className="sm:hidden">Import</span>
              <span className="hidden sm:inline">Import Books</span>
            </button>

            <div ref={moreMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setStorageOpen(false)
                  setMoreOpen((open) => !open)
                }}
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                aria-label="More tools"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-forest-border bg-forest-surface px-2.5 text-sm font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated sm:px-3"
              >
                <MoreVertical className="h-4 w-4 text-forest-muted" />
                <span className="hidden sm:inline">More</span>
                {vocabDueCount > 0 && (
                  <span className="rounded-full bg-status-ok-bg px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-status-ok">
                    {vocabDueCount}
                  </span>
                )}
              </button>

              {moreOpen && (
                <div
                  role="menu"
                  aria-label="Library tools"
                  className="absolute right-0 top-full z-40 mt-2 w-[min(calc(100vw-1.5rem),18rem)] rounded-xl border border-forest-border bg-forest-surface p-1.5 shadow-2xl"
                >
                  {storageStatus && (
                    <div className="mb-1 border-b border-forest-border px-3 py-2 text-[11px] lg:hidden">
                      <p className="inline-flex items-center gap-1.5 font-medium text-forest-text">
                        <ShieldCheck
                          className={`h-3.5 w-3.5 ${
                            storageStatus.persisted
                              ? 'text-status-ok'
                              : 'text-forest-accent'
                          }`}
                        />
                        Saved on this device
                      </p>
                      <p className="mt-0.5 text-forest-muted">
                        {engineLabel} ·{' '}
                        {storageStatus.persisted ? 'Persisted' : 'Standard'} ·{' '}
                        {formatMegabytes(storageStatus.usage)} used
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false)
                      onOpenAnalytics()
                    }}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-forest-text transition-colors hover:bg-forest-elevated"
                  >
                    <BarChart3 className="h-4 w-4 shrink-0 text-forest-accent" />
                    <span>Insights</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false)
                      onOpenOpdsCatalogs()
                    }}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-forest-text transition-colors hover:bg-forest-elevated"
                  >
                    <Globe className="h-4 w-4 shrink-0 text-forest-accent" />
                    <span>Catalogs (OPDS)</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false)
                      onOpenVocabulary()
                    }}
                    className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-sm text-forest-text transition-colors hover:bg-forest-elevated"
                  >
                    <span className="inline-flex items-center gap-3">
                      <GraduationCap className="h-4 w-4 shrink-0 text-status-ok" />
                      <span>Study</span>
                    </span>
                    {vocabDueCount > 0 && (
                      <span className="rounded-full bg-status-ok-bg px-2 py-0.5 text-[11px] font-semibold tabular-nums text-status-ok">
                        {vocabDueCount} due
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false)
                      onOpenBackup()
                    }}
                    className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-forest-text transition-colors hover:bg-forest-elevated"
                  >
                    <Lock className="h-4 w-4 shrink-0 text-status-ok" />
                    <span>Backup / Sync</span>
                  </button>

                  {folderSupported && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={anyBusy}
                      onClick={() => {
                        setMoreOpen(false)
                        void onMountFolder()
                      }}
                      className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-forest-text transition-colors hover:bg-forest-elevated disabled:opacity-50"
                    >
                      <FolderPlus className="h-4 w-4 shrink-0 text-forest-accent" />
                      <span>Mount Folder</span>
                    </button>
                  )}

                  <ThemeBar />
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-3 py-4 sm:gap-5 sm:px-6 sm:py-5">
        {anyBusy && importProgress && (
          <div
            role="status"
            className="flex items-center gap-3 rounded-xl border border-forest-accent/30 bg-forest-surface/30 px-4 py-3 text-sm text-forest-text"
          >
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-forest-accent" />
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
            className="flex items-start justify-between gap-3 rounded-xl border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-danger" />
              <span>{folderError}</span>
            </div>
            <button
              type="button"
              onClick={onDismissFolderError}
              aria-label="Dismiss folder error"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-status-danger transition-colors hover:bg-status-danger-bg -my-2 -mr-2"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {mountedFolders.length > 0 && (
          <section
            aria-label="Mounted local folders"
            className="rounded-xl border border-forest-border/90 bg-forest-surface/50 p-3.5"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h2 className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-forest-muted">
                <Folder className="h-3.5 w-3.5 text-forest-accent" />
                Mounted Folders
              </h2>
              <span className="hidden text-[11px] text-forest-dim sm:inline">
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
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-forest-border bg-forest-bg/80 px-3 py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Folder className="h-4 w-4 text-forest-accent" />
                      <span className="font-medium text-forest-text">
                        {folder.name}
                      </span>
                      <span className="rounded bg-forest-elevated px-1.5 py-0.5 tabular-nums text-forest-muted">
                        {folder.bookCount}{' '}
                        {folder.bookCount === 1 ? 'book' : 'books'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 border-l border-forest-border pl-2">
                      <button
                        type="button"
                        disabled={anyBusy}
                        onClick={() => void onRescanFolder(folder.id)}
                        title="Rescan folder for new or removed books (also re-authorizes read access)"
                        className="inline-flex min-h-[44px] items-center gap-1 rounded px-2.5 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-accent-hover disabled:opacity-40"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        Rescan
                      </button>

                      {isConfirmingUnmount ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmUnmountId(null)}
                            className="inline-flex min-h-[44px] items-center rounded px-2.5 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={anyBusy}
                            onClick={() => void handleUnmountClick(folder)}
                            title="Removes library entries only — your files on disk are never modified"
                            className="inline-flex min-h-[44px] items-center gap-1 rounded bg-status-danger-bg px-2.5 font-medium text-status-danger transition-colors hover:opacity-90 disabled:opacity-40"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            Confirm
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={anyBusy}
                          onClick={() => void handleUnmountClick(folder)}
                          title="Unmount folder (removes links from Sanctum only; keeps files on disk)"
                          className="inline-flex min-h-[44px] items-center gap-1 rounded px-2.5 text-forest-muted transition-colors hover:bg-status-danger-bg hover:text-status-danger disabled:opacity-40"
                        >
                          <Unlink className="h-3.5 w-3.5" />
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
          <div className="flex flex-1 items-center justify-center py-12">
            <div
              data-dragging={isDragging ? 'true' : undefined}
              className="sanctum-empty-dropzone flex w-full max-w-xl flex-col items-center rounded-2xl border border-dashed border-forest-border bg-forest-surface/85 px-6 py-12 text-center backdrop-blur transition-colors sm:px-8"
            >
              <ThemeEmptyIllustration themeId={themeId} />
              <h2 className="mt-4 text-lg font-semibold text-forest-text">
                {theme.emptyHeading}
              </h2>
              <p className="mt-2 max-w-md text-sm text-forest-muted">
                Drop a book anywhere here, or import from your device.
                Everything stays offline.
              </p>
              <div className="mt-6 flex flex-col items-center gap-2.5 sm:flex-row">
                <button
                  type="button"
                  disabled={anyBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-forest-accent px-5 text-sm font-semibold text-forest-on-accent transition-colors hover:bg-forest-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Upload className="h-4 w-4" />
                  Import Books
                </button>
                <button
                  type="button"
                  disabled={anyBusy}
                  onClick={() => void onTrySampleBook()}
                  className="sanctum-empty-sample-btn inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-forest-border bg-forest-bg/70 px-4 text-sm font-medium text-forest-accent-hover transition-colors hover:border-forest-accent/50 hover:bg-forest-elevated disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  Try a sample book
                </button>
              </div>
            </div>
          </div>
        ) : (
          <section aria-label="Library books" className="space-y-4">
            <div className="relative z-10 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-dim" />
                  <input
                    type="search"
                    value={filters.query}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, query: e.target.value }))
                    }
                    placeholder="Filter title, author, series, tag…"
                    aria-label="Filter library"
                    className="min-h-[44px] w-full rounded-xl border border-forest-border bg-forest-surface py-2 pl-9 pr-3 text-sm text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setFiltersOpen((open) => !open)}
                  aria-expanded={filtersOpen}
                  aria-controls="library-collapsible-filters"
                  className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium transition-colors ${
                    filtersOpen || activeFilterCount > 0
                      ? 'border-forest-accent bg-forest-elevated text-forest-text'
                      : 'border-forest-border bg-forest-surface text-forest-text hover:bg-forest-elevated'
                  }`}
                >
                  <SlidersHorizontal className="h-4 w-4 text-forest-accent" />
                  <span>Filters</span>
                  {activeFilterCount > 0 && (
                    <span className="rounded-full bg-forest-accent px-1.5 py-0.5 text-[10px] font-bold leading-none tabular-nums text-forest-on-accent">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              </div>

              <div className="relative min-w-0">
                <div
                  ref={statusTabsRef}
                  className={`flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap ${
                    statusScrollState.isScrollable ? 'pr-6' : ''
                  }`}
                  style={
                    statusScrollState.canScrollLeft &&
                    statusScrollState.canScrollRight
                      ? {
                          maskImage:
                            'linear-gradient(to right, transparent 0px, black 28px, black calc(100% - 34px), transparent 100%)',
                          WebkitMaskImage:
                            'linear-gradient(to right, transparent 0px, black 28px, black calc(100% - 34px), transparent 100%)',
                        }
                      : statusScrollState.canScrollLeft
                        ? {
                            maskImage:
                              'linear-gradient(to right, transparent 0px, black 28px, black 100%)',
                            WebkitMaskImage:
                              'linear-gradient(to right, transparent 0px, black 28px, black 100%)',
                          }
                        : statusScrollState.canScrollRight
                          ? {
                              maskImage:
                                'linear-gradient(to right, black 0px, black calc(100% - 34px), transparent 100%)',
                              WebkitMaskImage:
                                'linear-gradient(to right, black 0px, black calc(100% - 34px), transparent 100%)',
                            }
                          : undefined
                  }
                  role="tablist"
                  aria-label="Reading status"
                >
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
                        className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition-colors ${
                          active
                            ? 'border-forest-accent bg-forest-elevated text-forest-text'
                            : 'border-forest-border bg-forest-surface text-forest-muted hover:bg-forest-elevated hover:text-forest-text'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span className="tabular-nums text-[11px] opacity-75">
                          {statusCounts[tab.id]}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {filtersOpen && (
                <div
                  id="library-collapsible-filters"
                  className="space-y-3 rounded-xl border border-forest-border bg-forest-surface p-3.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        aria-label="Filter by shelf"
                        value={filters.shelfId ?? ''}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            shelfId: e.target.value || null,
                          }))
                        }
                        className="min-h-[44px] rounded-lg border border-forest-border/90 bg-forest-bg px-3 text-xs text-forest-text outline-none focus:border-forest-accent"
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
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-forest-border/90 bg-forest-bg text-forest-muted transition-colors hover:border-status-danger-border hover:text-status-danger"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}

                      {showShelfCreator ? (
                        <div className="flex items-center gap-1.5">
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
                            className="min-h-[44px] w-32 rounded-lg border border-forest-accent/60 bg-forest-bg px-2.5 text-xs text-forest-text outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleQuickCreateShelf()}
                            className="min-h-[44px] rounded-lg bg-forest-accent px-3 text-xs font-medium text-forest-on-accent hover:bg-forest-accent-hover"
                          >
                            Add
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowShelfCreator(false)}
                            aria-label="Cancel new shelf"
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-forest-muted hover:bg-forest-elevated hover:text-forest-text"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowShelfCreator(true)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-forest-border/90 bg-forest-bg px-3 text-xs text-forest-muted transition-colors hover:border-forest-accent/50 hover:text-forest-accent-hover"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          New Shelf
                        </button>
                      )}
                    </div>

                    <select
                      aria-label="Filter by reading length"
                      value={filters.readingTime}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          readingTime: e.target.value as ReadingTimeFilter,
                        }))
                      }
                      className="min-h-[44px] rounded-lg border border-forest-border/90 bg-forest-bg px-3 text-xs text-forest-text outline-none focus:border-forest-accent"
                    >
                      <option value="any">Any length</option>
                      <option value="quick">Quick (&lt; 2h)</option>
                      <option value="medium">Medium (2–6h)</option>
                      <option value="long">Long (6h+)</option>
                    </select>

                    <select
                      aria-label="Sort books"
                      value={filters.sort}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          sort: e.target.value as LibrarySortOption,
                        }))
                      }
                      className="min-h-[44px] rounded-lg border border-forest-border/90 bg-forest-bg px-3 text-xs text-forest-text outline-none focus:border-forest-accent"
                    >
                      <option value="recently_opened">Recently Opened</option>
                      <option value="recently_added">Recently Added</option>
                      <option value="title_asc">Title (A–Z)</option>
                      <option value="author_asc">Author (A–Z)</option>
                      <option value="progress_desc">Progress</option>
                      <option value="reading_time_asc">Reading Time</option>
                      <option value="series_order">Series Order</option>
                    </select>

                    <button
                      type="button"
                      aria-pressed={groupBySeries}
                      onClick={toggleGroupBySeries}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                        groupBySeries
                          ? 'border-forest-accent/50 bg-forest-accent/15 text-forest-text'
                          : 'border-forest-border/90 bg-forest-bg text-forest-muted hover:border-forest-border'
                      }`}
                    >
                      <Layers className="h-3.5 w-3.5 text-forest-accent" />
                      <span>Group by Series</span>
                    </button>

                    {missingEpubCoverCount > 0 && (
                      <button
                        type="button"
                        disabled={refreshingCovers || anyBusy}
                        onClick={() => void onRefreshMissingCovers()}
                        title={`Scan ${missingEpubCoverCount} EPUB book${missingEpubCoverCount === 1 ? '' : 's'} missing covers`}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-forest-border/90 bg-forest-bg px-3 text-xs text-forest-muted transition-colors hover:border-forest-accent/50 hover:text-forest-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {refreshingCovers ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-forest-accent" />
                        ) : (
                          <ImagePlus className="h-3.5 w-3.5 text-forest-accent" />
                        )}
                        <span>Find Missing Covers</span>
                      </button>
                    )}

                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={() =>
                          setFilters(DEFAULT_LIBRARY_FILTER_STATE)
                        }
                        className="min-h-[44px] rounded-lg px-3 text-xs font-medium text-forest-accent hover:bg-forest-elevated hover:text-forest-accent-hover"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>

                  {allTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-forest-border/70 pt-2.5">
                      <span className="mr-1 text-[11px] uppercase tracking-wider text-forest-dim">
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
                            className={`min-h-[36px] rounded-full border px-3 text-xs transition-colors ${
                              active
                                ? 'border-forest-accent/50 bg-forest-accent/20 text-forest-text'
                                : 'border-forest-border/80 bg-forest-bg/60 text-forest-muted hover:border-forest-border hover:text-forest-text'
                            }`}
                          >
                            #{tag}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {visibleBooks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-forest-border bg-forest-surface/30 px-6 py-12 text-center">
                <p className="text-sm font-medium text-forest-muted">
                  No books match your active filters.
                </p>
                <button
                  type="button"
                  onClick={() => setFilters(DEFAULT_LIBRARY_FILTER_STATE)}
                  className="mt-3 min-h-[44px] rounded-lg px-4 text-xs font-medium text-forest-accent hover:bg-forest-elevated hover:text-forest-accent-hover"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              (() => {
                const renderBookCard = (book: BookRecord) => {
                  const progress = progressMap.get(book.id)
                  const percent = Math.round(
                    Math.min(1, Math.max(0, progress?.fraction ?? 0)) * 100,
                  )
                  const isLinked = book.storageType === 'folder'
                  const isMenuOpen = openCardMenuId === book.id
                  const isConfirming = confirmDeleteId === book.id
                  const isDeleting = deletingId === book.id
                  const readMinutes = getEffectiveReadingMinutes(book)
                  const { title: mainTitle, subtitle } = splitTitleSubtitle(
                    book.title,
                  )
                  const displayAuthor =
                    normalizeAuthorName(book.author) || 'Unknown Author'
                  const bookShelfNames = (book.shelves ?? [])
                    .map((id) => shelfNameMap.get(id))
                    .filter((name): name is string => Boolean(name))

                  return (
                    <article
                      key={book.id}
                      className="group relative flex flex-col rounded-xl border border-forest-border bg-forest-surface shadow-forest-card transition-all hover:border-forest-accent/40 hover:bg-forest-elevated/40"
                    >
                      <EmberCardRibbon visible={themeId === 'ember' && !isLinked} />
                      <button
                        type="button"
                        onClick={() => {
                          setOpenCardMenuId(null)
                          setConfirmDeleteId(null)
                          onOpenBook(book)
                        }}
                        className="flex flex-1 flex-col overflow-hidden rounded-t-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-accent"
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden bg-forest-bg">
                          {book.coverDataUrl ? (
                            <img
                              src={book.coverDataUrl}
                              alt={`${mainTitle} cover`}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                              loading="lazy"
                            />
                          ) : (
                            <ThemeFallbackCover
                              themeId={themeId}
                              title={mainTitle}
                            />
                          )}

                          {isLinked && (
                            <span
                              title={`Zero-copy link from mounted folder${book.relativePath ? `: ${book.relativePath}` : ''}`}
                              className="absolute right-2 top-2 inline-flex items-center gap-1 rounded border border-forest-border/40 bg-forest-bg/80 px-1.5 py-0.5 text-[10px] font-medium text-forest-text backdrop-blur"
                            >
                              <Folder className="h-2.5 w-2.5 text-forest-accent" />
                              Linked
                            </span>
                          )}

                          {book.seriesName && (
                            <span className="absolute bottom-2 left-2 max-w-[90%] truncate rounded border border-forest-border/50 bg-forest-bg/85 px-1.5 py-0.5 text-[10px] font-medium text-forest-text backdrop-blur">
                              {book.seriesName}
                              {book.seriesIndex !== undefined
                                ? ` #${book.seriesIndex}`
                                : ''}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col justify-between gap-2 p-2.5 sm:p-3">
                          <div className="space-y-1">
                            <div>
                              <h3
                                className="line-clamp-2 text-sm font-medium leading-snug text-forest-text group-hover:text-forest-accent-hover"
                                title={book.title}
                              >
                                {mainTitle}
                              </h3>
                              {subtitle && (
                                <p className="mt-0.5 hidden text-[11px] text-forest-dim sm:line-clamp-1">
                                  {subtitle}
                                </p>
                              )}
                              <p className="mt-0.5 line-clamp-1 text-xs text-forest-muted">
                                {displayAuthor}
                              </p>
                            </div>

                            <p className="inline-flex flex-wrap items-center gap-1 text-[11px] text-forest-muted">
                              <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-forest-muted">
                                {book.format}
                              </span>
                              {readMinutes !== undefined && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-0.5 tabular-nums">
                                    <Clock className="h-2.5 w-2.5" />
                                    {formatReadingTime(readMinutes)}
                                  </span>
                                </>
                              )}
                            </p>

                            {bookShelfNames.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {bookShelfNames.slice(0, 2).map((name) => (
                                  <span
                                    key={name}
                                    className="max-w-full truncate rounded bg-forest-accent/10 px-1.5 py-0.5 text-[10px] text-forest-accent-hover"
                                  >
                                    {name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="space-y-0.5">
                            <ThemeReadingProgress
                              themeId={themeId}
                              percent={percent}
                              label={`${mainTitle} reading progress`}
                            />
                            <div className="flex items-center justify-between text-[11px] tabular-nums text-forest-dim">
                              <span>
                                {percent}% {theme.progressSuffix}
                              </span>
                              <span>{formatMegabytes(book.fileSize)}</span>
                            </div>
                          </div>
                        </div>
                      </button>

                      <div
                        data-card-menu-root
                        className="relative flex items-center justify-between gap-1 border-t border-forest-border/80 pl-2.5 pr-1"
                      >
                        <span
                          className={`truncate rounded border px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE_STYLES[book.status]}`}
                        >
                          {STATUS_LABELS[book.status]}
                        </span>

                        <button
                          type="button"
                          onClick={(event) => {
                            setConfirmDeleteId(null)
                            if (openCardMenuId === book.id) {
                              setOpenCardMenuId(null)
                              setCardMenuPos(null)
                            } else {
                              setCardMenuPos(
                                computeCardMenuPosition(
                                  event.currentTarget.getBoundingClientRect(),
                                ),
                              )
                              setOpenCardMenuId(book.id)
                            }
                          }}
                          aria-label={`Actions for ${mainTitle}`}
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {isMenuOpen && cardMenuPos && (
                          <div
                            role="menu"
                            data-card-floating-menu
                            aria-label={`Actions for ${mainTitle}`}
                            style={{
                              left: cardMenuPos.left,
                              width: cardMenuPos.width,
                              top: cardMenuPos.top,
                              bottom: cardMenuPos.bottom,
                              maxHeight: cardMenuPos.maxHeight,
                            }}
                            className="fixed z-50 overflow-y-auto rounded-xl border border-forest-border bg-forest-surface p-1.5 shadow-2xl"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenCardMenuId(null)
                                setEditingBook(book)
                              }}
                              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs font-medium text-forest-text hover:bg-forest-elevated"
                            >
                              <Pencil className="h-4 w-4 text-forest-accent" />
                              Edit metadata
                            </button>

                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenCardMenuId(null)
                                setManageSeriesState({
                                  seriesName: book.seriesName ?? '',
                                  bookId: book.id,
                                })
                              }}
                              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs font-medium text-forest-text hover:bg-forest-elevated"
                            >
                              <Layers className="h-4 w-4 text-forest-accent" />
                              Set Series &amp; Order…
                            </button>

                            <div className="my-1 border-t border-forest-border pt-1">
                              <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-forest-dim">
                                Change status
                              </p>
                              {(
                                Object.entries(STATUS_LABELS) as Array<
                                  [BookStatus, string]
                                >
                              ).map(([value, label]) => {
                                const selected = book.status === value
                                return (
                                  <button
                                    key={value}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={selected}
                                    onClick={() => {
                                      setOpenCardMenuId(null)
                                      void onUpdateBookMetadata(book.id, {
                                        status: value,
                                      })
                                    }}
                                    className={`flex min-h-[44px] w-full items-center justify-between rounded-lg px-3 text-left text-xs transition-colors ${
                                      selected
                                        ? 'bg-forest-accent/15 font-medium text-forest-text'
                                        : 'text-forest-muted hover:bg-forest-elevated'
                                    }`}
                                  >
                                    <span>{label}</span>
                                    {selected && (
                                      <CheckCircle2 className="h-3.5 w-3.5 text-forest-accent" />
                                    )}
                                  </button>
                                )
                              })}
                            </div>

                            <div className="mt-1 border-t border-forest-border pt-1">
                              {isConfirming ? (
                                <div className="flex items-center gap-1 px-1">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="min-h-[44px] flex-1 rounded-lg px-2 text-xs text-forest-muted hover:bg-forest-elevated"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => void handleDeleteClick(book)}
                                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1 rounded-lg bg-status-danger-bg px-2 text-xs font-medium text-status-danger hover:opacity-90 disabled:opacity-50"
                                  >
                                    {isDeleting && (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    )}
                                    {isLinked ? 'Unlink' : 'Confirm'}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => setConfirmDeleteId(book.id)}
                                  className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 text-left text-xs font-medium text-status-danger hover:bg-status-danger-bg"
                                >
                                  {isLinked ? (
                                    <Unlink className="h-4 w-4" />
                                  ) : (
                                    <Trash2 className="h-4 w-4" />
                                  )}
                                  {isLinked
                                    ? 'Remove link (keeps file)'
                                    : 'Delete book'}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </article>
                  )
                }

                if (groupedBooks && groupedBooks.groups.length > 0) {
                  return (
                    <div className="space-y-6">
                      {groupedBooks.groups.map((group) => {
                        const isCollapsed = collapsedSeries.has(group.key)
                        return (
                          <div key={group.key} className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-forest-border/80 pb-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setCollapsedSeries((prev) => {
                                    const next = new Set(prev)
                                    if (next.has(group.key)) {
                                      next.delete(group.key)
                                    } else {
                                      next.add(group.key)
                                    }
                                    return next
                                  })
                                }
                                aria-expanded={!isCollapsed}
                                className="inline-flex min-h-[44px] items-center gap-2 text-left text-sm font-semibold text-forest-text hover:text-forest-accent-hover"
                              >
                                {isCollapsed ? (
                                  <ChevronRight className="h-4 w-4 text-forest-muted" />
                                ) : (
                                  <ChevronDown className="h-4 w-4 text-forest-accent" />
                                )}
                                <span>{group.name}</span>
                                <span className="rounded-full bg-forest-elevated px-2 py-0.5 text-[11px] font-medium tabular-nums text-forest-muted">
                                  {group.books.length}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setManageSeriesState({
                                    seriesName: group.name,
                                  })
                                }
                                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-forest-border bg-forest-surface px-3 text-xs font-medium text-forest-accent-hover hover:border-forest-accent/40 hover:bg-forest-elevated"
                              >
                                <Layers className="h-3.5 w-3.5" />
                                Manage Series
                              </button>
                            </div>

                            {!isCollapsed && (
                              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                                {group.books.map(renderBookCard)}
                              </div>
                            )}
                          </div>
                        )
                      })}

                      {groupedBooks.standalone.length > 0 && (
                        <div className="space-y-3">
                          <h3 className="border-b border-forest-border/80 pb-2 text-xs font-semibold uppercase tracking-wider text-forest-muted">
                            Standalone Books ({groupedBooks.standalone.length})
                          </h3>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                            {groupedBooks.standalone.map(renderBookCard)}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                }

                return (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                    {visibleBooks.map(renderBookCard)}
                  </div>
                )
              })()
            )}
          </section>
        )}
      </main>

      {lastImportResult && (
        <ImportToast
          result={lastImportResult}
          onDismiss={onDismissImportResult}
        />
      )}

      {!lastImportResult && coverRefreshMessage && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-50 flex w-[min(92vw,28rem)] -translate-x-1/2 items-center justify-between gap-3 rounded-xl border border-l-[3px] border-forest-border border-l-forest-accent bg-forest-surface/95 py-1.5 pl-4 pr-1.5 text-sm text-forest-text shadow-xl backdrop-blur"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5 leading-snug">
            <ImagePlus className="h-4 w-4 shrink-0 text-forest-accent" />
            <span>{coverRefreshMessage}</span>
          </div>
          <button
            type="button"
            onClick={onDismissCoverRefreshMessage}
            aria-label="Dismiss cover scan notification"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-lg text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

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

      {manageSeriesState && (
        <ManageSeriesModal
          books={books}
          initialSeriesName={manageSeriesState.seriesName}
          initialBookId={manageSeriesState.bookId}
          onSaveBatch={onBatchUpdateBookMetadata}
          onClose={() => setManageSeriesState(null)}
        />
      )}

      {isDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-forest-bg/80 p-6 backdrop-blur-sm">
          <div className="flex w-full max-w-lg flex-col items-center rounded-2xl border-2 border-dashed border-forest-accent bg-forest-surface/90 px-8 py-14 text-center shadow-2xl">
            <Upload className="h-10 w-10 text-forest-accent" />
            <h2 className="mt-4 text-lg font-semibold text-forest-text">
              Drop books to import into Sanctum
            </h2>
            <p className="mt-1.5 text-sm text-forest-muted">
              Supports EPUB, PDF, MOBI, AZW3, FB2, and CBZ — stored locally
              offline.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
