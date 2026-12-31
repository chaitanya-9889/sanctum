import { Loader2 } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { GlobalSearchModal } from './library/GlobalSearchModal'
import { LibraryView } from './library/LibraryView'
import {
  getBookMetadataBackfillPatch,
  shouldAutoPromoteToReading,
} from './library/metadataNormalize'
import { createSampleBookFile } from './library/sampleBook'
import {
  importBookFiles,
  refreshMissingEpubCovers,
} from './storage/bookImporter'
import {
  deleteBookRecords,
  deleteShelf,
  getAllProgress,
  listBooks,
  listBooksByFolder,
  listMountedFolders,
  listShelves,
  listVocabularyCards,
  saveShelf,
  updateBookMetadata,
  updateMountedFolderCount,
} from './storage/db'
import {
  isFolderMountSupported,
  mountLocalFolder,
  readMountedBookFile,
  rescanMountedFolder,
  unmountLocalFolder,
} from './storage/folderMount'
import { binaryStorage } from './storage/opfs'
import {
  getStorageEstimate,
  requestStoragePersistence,
} from './storage/persistence'
import type {
  BookMetadataPatch,
  BookRecord,
  ImportResult,
  MountedFolderRecord,
  PendingJumpTarget,
  ReadingProgress,
  ShelfRecord,
  StorageStatus,
} from './types/book'

const ReaderShell = lazy(() =>
  import('./reader/ReaderShell').then((module) => ({
    default: module.ReaderShell,
  })),
)
const ConverterModal = lazy(() =>
  import('./converter/ConverterModal').then((module) => ({
    default: module.ConverterModal,
  })),
)
const EpubToPdfModal = lazy(() =>
  import('./converter/EpubToPdfModal').then((module) => ({
    default: module.EpubToPdfModal,
  })),
)
const AnalyticsModal = lazy(() =>
  import('./analytics/AnalyticsModal').then((module) => ({
    default: module.AnalyticsModal,
  })),
)
const BackupModal = lazy(() =>
  import('./security/BackupModal').then((module) => ({
    default: module.BackupModal,
  })),
)
const OpdsCatalogModal = lazy(() =>
  import('./opds/OpdsCatalogModal').then((module) => ({
    default: module.OpdsCatalogModal,
  })),
)
const VocabularyModal = lazy(() =>
  import('./study/VocabularyModal').then((module) => ({
    default: module.VocabularyModal,
  })),
)

export default function App() {
  const [books, setBooks] = useState<BookRecord[]>([])
  const [shelves, setShelves] = useState<ShelfRecord[]>([])
  const [mountedFolders, setMountedFolders] = useState<MountedFolderRecord[]>(
    [],
  )
  const [progressMap, setProgressMap] = useState<Map<string, ReadingProgress>>(
    () => new Map(),
  )
  const [storageStatus, setStorageStatus] = useState<StorageStatus | null>(null)
  const [selectedBook, setSelectedBook] = useState<BookRecord | null>(null)
  const [pendingTarget, setPendingTarget] = useState<PendingJumpTarget | null>(
    null,
  )
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false)
  const [converterOpen, setConverterOpen] = useState(false)
  const [converterTargetBook, setConverterTargetBook] =
    useState<BookRecord | null>(null)
  const [exportPdfBook, setExportPdfBook] = useState<BookRecord | null>(null)
  const [analyticsOpen, setAnalyticsOpen] = useState(false)
  const [backupOpen, setBackupOpen] = useState(false)
  const [opdsOpen, setOpdsOpen] = useState(false)
  const [vocabOpen, setVocabOpen] = useState(false)
  const [vocabDueCount, setVocabDueCount] = useState(0)
  const [initializing, setInitializing] = useState(true)
  const [importing, setImporting] = useState(false)
  const [folderBusyId, setFolderBusyId] = useState<string | null>(null)
  const [folderError, setFolderError] = useState<string | null>(null)
  const [importProgress, setImportProgress] = useState<{
    current: number
    total: number
    fileName: string
  } | null>(null)
  const [lastImportResult, setLastImportResult] =
    useState<ImportResult | null>(null)
  const [refreshingCovers, setRefreshingCovers] = useState(false)
  const [coverRefreshMessage, setCoverRefreshMessage] = useState<string | null>(
    null,
  )

  const folderSupported = isFolderMountSupported()

  const refreshVocabDueCount = useCallback(async () => {
    const cards = await listVocabularyCards().catch(() => [])
    const now = Date.now()
    setVocabDueCount(cards.filter((card) => card.nextReviewAt <= now).length)
  }, [])

  const backfillBooks = useCallback(
    async (
      loadedBooks: BookRecord[],
      loadedProgress: Map<string, ReadingProgress>,
    ): Promise<BookRecord[]> => {
      const updatedBooks = await Promise.all(
        loadedBooks.map(async (book) => {
          const patch = getBookMetadataBackfillPatch(
            book,
            loadedProgress.get(book.id),
          )
          if (!patch) return book
          const saved = await updateBookMetadata(book.id, patch).catch(
            () => undefined,
          )
          return saved ?? { ...book, ...patch }
        }),
      )
      return updatedBooks
    },
    [],
  )

  const refreshLibrary = useCallback(async () => {
    const [
      rawBooks,
      nextShelves,
      nextFolders,
      nextProgress,
      nextStorage,
      nextVocab,
    ] = await Promise.all([
      listBooks(),
      listShelves(),
      listMountedFolders(),
      getAllProgress(),
      getStorageEstimate(),
      listVocabularyCards().catch(() => []),
    ])
    const nextBooks = await backfillBooks(rawBooks, nextProgress)
    setBooks(nextBooks)
    setShelves(nextShelves)
    setMountedFolders(nextFolders)
    setProgressMap(nextProgress)
    setStorageStatus(nextStorage)
    const now = Date.now()
    setVocabDueCount(nextVocab.filter((card) => card.nextReviewAt <= now).length)
  }, [backfillBooks])

  useEffect(() => {
    let cancelled = false

    const bootstrap = async () => {
      try {
        const [
          initialStorage,
          rawBooks,
          initialShelves,
          initialFolders,
          initialProgress,
          initialVocab,
        ] = await Promise.all([
          requestStoragePersistence(),
          listBooks(),
          listShelves(),
          listMountedFolders(),
          getAllProgress(),
          listVocabularyCards().catch(() => []),
        ])
        const initialBooks = await backfillBooks(rawBooks, initialProgress)
        if (cancelled) return
        setStorageStatus(initialStorage)
        setBooks(initialBooks)
        setShelves(initialShelves)
        setMountedFolders(initialFolders)
        setProgressMap(initialProgress)
        const now = Date.now()
        setVocabDueCount(
          initialVocab.filter((card) => card.nextReviewAt <= now).length,
        )
      } catch (err: unknown) {
        console.error('Failed to initialize Sanctum storage:', err)
      } finally {
        if (!cancelled) {
          setInitializing(false)
        }
      }
    }

    void bootstrap()
    return () => {
      cancelled = true
    }
  }, [backfillBooks])

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        if (
          !selectedBook &&
          !converterOpen &&
          !exportPdfBook &&
          !analyticsOpen &&
          !backupOpen &&
          !opdsOpen &&
          !vocabOpen
        ) {
          event.preventDefault()
          setGlobalSearchOpen((open) => !open)
        }
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [
    analyticsOpen,
    backupOpen,
    converterOpen,
    exportPdfBook,
    opdsOpen,
    selectedBook,
    vocabOpen,
  ])

  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      if (importing) return
      setImporting(true)
      setFolderError(null)
      setLastImportResult(null)
      setImportProgress({ current: 0, total: files.length, fileName: '' })
      try {
        const result = await importBookFiles(files, (current, total, name) => {
          setImportProgress({ current, total, fileName: name })
        })
        setLastImportResult(result)
        await refreshLibrary()
      } finally {
        setImporting(false)
        setImportProgress(null)
      }
    },
    [importing, refreshLibrary],
  )

  const handleMountFolder = useCallback(async () => {
    if (importing || folderBusyId) return
    setImporting(true)
    setFolderError(null)
    setLastImportResult(null)
    setImportProgress({ current: 0, total: 0, fileName: 'Selecting folder…' })
    try {
      const scanResult = await mountLocalFolder((current, total, name) => {
        setImportProgress({ current, total, fileName: name })
      })
      if (!scanResult) return
      setLastImportResult(scanResult)
      await refreshLibrary()
    } catch (err: unknown) {
      setFolderError(
        err instanceof Error ? err.message : 'Unable to mount local folder.',
      )
    } finally {
      setImporting(false)
      setImportProgress(null)
    }
  }, [folderBusyId, importing, refreshLibrary])

  const handleRescanFolder = useCallback(
    async (folderId: string) => {
      if (importing || folderBusyId) return
      setFolderBusyId(folderId)
      setFolderError(null)
      setLastImportResult(null)
      setImportProgress({ current: 0, total: 0, fileName: 'Rescanning folder…' })
      try {
        const scanResult = await rescanMountedFolder(
          folderId,
          (current, total, name) => {
            setImportProgress({ current, total, fileName: name })
          },
        )
        setLastImportResult(scanResult)
        await refreshLibrary()
      } catch (err: unknown) {
        setFolderError(
          err instanceof Error ? err.message : 'Failed to rescan folder.',
        )
      } finally {
        setFolderBusyId(null)
        setImportProgress(null)
      }
    },
    [folderBusyId, importing, refreshLibrary],
  )

  const handleUnmountFolder = useCallback(
    async (folderId: string) => {
      if (folderBusyId) return
      setFolderBusyId(folderId)
      setFolderError(null)
      try {
        await unmountLocalFolder(folderId)
        await refreshLibrary()
      } catch (err: unknown) {
        setFolderError(
          err instanceof Error ? err.message : 'Failed to unmount folder.',
        )
      } finally {
        setFolderBusyId(null)
      }
    },
    [folderBusyId, refreshLibrary],
  )

  const handleCreateShelf = useCallback(
    async (name: string): Promise<ShelfRecord> => {
      const existing = shelves.find(
        (shelf) => shelf.name.toLowerCase() === name.toLowerCase(),
      )
      if (existing) return existing
      const record: ShelfRecord = {
        id: crypto.randomUUID(),
        name,
        createdAt: Date.now(),
      }
      await saveShelf(record)
      setShelves((prev) =>
        [...prev, record].sort((a, b) => a.name.localeCompare(b.name)),
      )
      return record
    },
    [shelves],
  )

  const handleDeleteShelf = useCallback(
    async (shelfId: string) => {
      await deleteShelf(shelfId)
      await refreshLibrary()
    },
    [refreshLibrary],
  )

  const handleUpdateBookMetadata = useCallback(
    async (bookId: string, patch: BookMetadataPatch) => {
      const updated = await updateBookMetadata(bookId, patch)
      if (updated) {
        setBooks((prev) =>
          prev.map((item) => (item.id === bookId ? updated : item)),
        )
        setSelectedBook((prev) => (prev?.id === bookId ? updated : prev))
      }
    },
    [],
  )

  const handleBatchUpdateBookMetadata = useCallback(
    async (updates: Array<{ bookId: string; patch: BookMetadataPatch }>) => {
      const updatedMap = new Map<string, BookRecord>()
      for (const item of updates) {
        const saved = await updateBookMetadata(item.bookId, item.patch)
        if (saved) updatedMap.set(saved.id, saved)
      }
      if (updatedMap.size > 0) {
        setBooks((prev) =>
          prev.map((book) => updatedMap.get(book.id) ?? book),
        )
        setSelectedBook((prev) =>
          prev ? (updatedMap.get(prev.id) ?? prev) : prev,
        )
      }
    },
    [],
  )

  const handleTrySampleBook = useCallback(async () => {
    if (importing) return
    setImporting(true)
    setFolderError(null)
    setLastImportResult(null)
    setImportProgress({
      current: 1,
      total: 1,
      fileName: 'Generating sample book…',
    })
    try {
      const sampleFile = createSampleBookFile()
      const result = await importBookFiles([sampleFile])
      setLastImportResult(result)
      await refreshLibrary()
      if (result.imported[0]) {
        setPendingTarget(null)
        setSelectedBook(result.imported[0])
      }
    } finally {
      setImporting(false)
      setImportProgress(null)
    }
  }, [importing, refreshLibrary])

  const handleRefreshMissingCovers = useCallback(async () => {
    if (refreshingCovers || importing) return
    setRefreshingCovers(true)
    setCoverRefreshMessage(null)
    try {
      const { scanned, updated } = await refreshMissingEpubCovers(
        books,
        (book) =>
          book.storageType === 'folder'
            ? readMountedBookFile(book)
            : binaryStorage.read(book.id),
      )
      await refreshLibrary()
      setCoverRefreshMessage(
        `Found covers for ${updated} of ${scanned} book${scanned === 1 ? '' : 's'}.`,
      )
    } catch (err: unknown) {
      setCoverRefreshMessage(
        err instanceof Error
          ? err.message
          : 'Failed to scan for missing EPUB covers.',
      )
    } finally {
      setRefreshingCovers(false)
    }
  }, [books, importing, refreshLibrary, refreshingCovers])

  const handleDeleteBook = useCallback(
    async (book: BookRecord) => {
      if (book.storageType !== 'folder') {
        await binaryStorage.delete(book.id)
      }
      await deleteBookRecords(book.id)
      if (book.storageType === 'folder' && book.folderId) {
        const remaining = await listBooksByFolder(book.folderId)
        await updateMountedFolderCount(book.folderId, remaining.length)
      }
      await refreshLibrary()
    },
    [refreshLibrary],
  )

  const handleImportConverted = useCallback(
    async (file: File): Promise<BookRecord | undefined> => {
      const result = await importBookFiles([file])
      await refreshLibrary()
      return result.imported[0]
    },
    [refreshLibrary],
  )

  const handleImportOpdsBookFile = useCallback(
    async (file: File): Promise<ImportResult> => {
      const result = await importBookFiles([file])
      await refreshLibrary()
      return result
    },
    [refreshLibrary],
  )

  const handleOpenConverter = useCallback((pdfBook?: BookRecord) => {
    setConverterTargetBook(pdfBook ?? null)
    setConverterOpen(true)
  }, [])

  const handleOpenBook = useCallback((book: BookRecord) => {
    setPendingTarget(null)
    setSelectedBook(book)
  }, [])

  const handleSelectSearchResult = useCallback(
    (book: BookRecord, target: PendingJumpTarget) => {
      setGlobalSearchOpen(false)
      setPendingTarget(target)
      setSelectedBook(book)
    },
    [],
  )

  const handleBackToLibrary = useCallback(() => {
    setSelectedBook(null)
    setPendingTarget(null)
    void refreshLibrary()
  }, [refreshLibrary])

  const handleBookProgressUpdate = useCallback(
    async (bookId: string, progress: { fraction: number; page?: number }) => {
      const target = books.find((item) => item.id === bookId)
      if (!target) return
      if (!shouldAutoPromoteToReading(target.status, target.format, progress)) {
        return
      }
      const updated = await updateBookMetadata(bookId, {
        status: 'reading',
      }).catch(() => undefined)
      if (updated) {
        setBooks((prev) =>
          prev.map((item) => (item.id === bookId ? updated : item)),
        )
        setSelectedBook((prev) => (prev?.id === bookId ? updated : prev))
      }
    },
    [books],
  )

  if (initializing) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-forest-bg text-forest-muted">
        <Loader2 className="h-6 w-6 animate-spin text-forest-accent" />
        <p className="text-sm">Loading Sanctum…</p>
      </div>
    )
  }

  if (selectedBook) {
    return (
      <Suspense
        fallback={
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-forest-bg text-forest-muted">
            <Loader2 className="h-6 w-6 animate-spin text-forest-accent" />
            <p className="text-sm">Opening reader…</p>
          </div>
        }
      >
        <ReaderShell
          book={selectedBook}
          libraryBooks={books}
          libraryShelves={shelves}
          initialTarget={pendingTarget}
          onBookUpdated={(updated) => {
            setSelectedBook(updated)
            setBooks((prev) =>
              prev.map((item) => (item.id === updated.id ? updated : item)),
            )
          }}
          onProgressUpdated={(fraction, page) => {
            void handleBookProgressUpdate(selectedBook.id, { fraction, page })
          }}
          onImportConverted={handleImportConverted}
          onOpenBook={handleOpenBook}
          onBack={handleBackToLibrary}
        />
      </Suspense>
    )
  }

  return (
    <>
      <LibraryView
        books={books}
        shelves={shelves}
        mountedFolders={mountedFolders}
        folderSupported={folderSupported}
        folderBusyId={folderBusyId}
        folderError={folderError}
        progressMap={progressMap}
        storageStatus={storageStatus}
        importing={importing}
        importProgress={importProgress}
        lastImportResult={lastImportResult}
        refreshingCovers={refreshingCovers}
        coverRefreshMessage={coverRefreshMessage}
        onDismissCoverRefreshMessage={() => setCoverRefreshMessage(null)}
        onRefreshMissingCovers={handleRefreshMissingCovers}
        onDismissImportResult={() => setLastImportResult(null)}
        onDismissFolderError={() => setFolderError(null)}
        onImportFiles={handleImportFiles}
        onMountFolder={handleMountFolder}
        onRescanFolder={handleRescanFolder}
        onUnmountFolder={handleUnmountFolder}
        onCreateShelf={handleCreateShelf}
        onDeleteShelf={handleDeleteShelf}
        onUpdateBookMetadata={handleUpdateBookMetadata}
        onBatchUpdateBookMetadata={handleBatchUpdateBookMetadata}
        onTrySampleBook={handleTrySampleBook}
        onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
        onOpenConverter={handleOpenConverter}
        onOpenAnalytics={() => setAnalyticsOpen(true)}
        onOpenBackup={() => setBackupOpen(true)}
        onOpenOpdsCatalogs={() => setOpdsOpen(true)}
        onOpenVocabulary={() => setVocabOpen(true)}
        vocabDueCount={vocabDueCount}
        onExportEpubToPdf={(book) => setExportPdfBook(book)}
        onOpenBook={handleOpenBook}
        onDeleteBook={handleDeleteBook}
      />
      {globalSearchOpen && (
        <GlobalSearchModal
          books={books}
          onSelectResult={handleSelectSearchResult}
          onClose={() => setGlobalSearchOpen(false)}
        />
      )}
      {converterOpen && (
        <Suspense fallback={null}>
          <ConverterModal
            preloadedBook={converterTargetBook}
            onImportConverted={handleImportConverted}
            onOpenBook={handleOpenBook}
            onClose={() => {
              setConverterOpen(false)
              setConverterTargetBook(null)
            }}
          />
        </Suspense>
      )}
      {exportPdfBook && (
        <Suspense fallback={null}>
          <EpubToPdfModal
            book={exportPdfBook}
            onClose={() => setExportPdfBook(null)}
          />
        </Suspense>
      )}
      {analyticsOpen && (
        <Suspense fallback={null}>
          <AnalyticsModal
            books={books}
            onOpenBook={handleOpenBook}
            onClose={() => setAnalyticsOpen(false)}
          />
        </Suspense>
      )}
      {backupOpen && (
        <Suspense fallback={null}>
          <BackupModal
            onRestored={refreshLibrary}
            onClose={() => setBackupOpen(false)}
          />
        </Suspense>
      )}
      {opdsOpen && (
        <Suspense fallback={null}>
          <OpdsCatalogModal
            onImportBookFile={handleImportOpdsBookFile}
            onOpenBook={handleOpenBook}
            onClose={() => setOpdsOpen(false)}
          />
        </Suspense>
      )}
      {vocabOpen && (
        <Suspense fallback={null}>
          <VocabularyModal
            onDeckChanged={() => void refreshVocabDueCount()}
            onClose={() => setVocabOpen(false)}
          />
        </Suspense>
      )}
    </>
  )
}
