import { Loader2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { LibraryView } from './library/LibraryView'
import { ReaderShell } from './reader/ReaderShell'
import { importBookFiles } from './storage/bookImporter'
import {
  deleteBookRecords,
  getAllProgress,
  listBooks,
} from './storage/db'
import { binaryStorage } from './storage/opfs'
import {
  getStorageEstimate,
  requestStoragePersistence,
} from './storage/persistence'
import type {
  BookRecord,
  ImportResult,
  ReadingProgress,
  StorageStatus,
} from './types/book'

export default function App() {
  const [books, setBooks] = useState<BookRecord[]>([])
  const [progressMap, setProgressMap] = useState<Map<string, ReadingProgress>>(
    () => new Map(),
  )
  const [storageStatus, setStorageStatus] = useState<StorageStatus | null>(null)
  const [selectedBook, setSelectedBook] = useState<BookRecord | null>(null)
  const [initializing, setInitializing] = useState(true)
  const [importing, setImporting] = useState(false)
  const [importProgress, setImportProgress] = useState<{
    current: number
    total: number
    fileName: string
  } | null>(null)
  const [lastImportResult, setLastImportResult] =
    useState<ImportResult | null>(null)

  const refreshLibrary = useCallback(async () => {
    const [nextBooks, nextProgress, nextStorage] = await Promise.all([
      listBooks(),
      getAllProgress(),
      getStorageEstimate(),
    ])
    setBooks(nextBooks)
    setProgressMap(nextProgress)
    setStorageStatus(nextStorage)
  }, [])

  useEffect(() => {
    let cancelled = false

    const bootstrap = async () => {
      try {
        const [initialStorage, initialBooks, initialProgress] =
          await Promise.all([
            requestStoragePersistence(),
            listBooks(),
            getAllProgress(),
          ])
        if (cancelled) return
        setStorageStatus(initialStorage)
        setBooks(initialBooks)
        setProgressMap(initialProgress)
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
  }, [])

  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      if (importing) return
      setImporting(true)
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

  const handleDeleteBook = useCallback(
    async (book: BookRecord) => {
      await binaryStorage.delete(book.id)
      await deleteBookRecords(book.id)
      await refreshLibrary()
    },
    [refreshLibrary],
  )

  const handleBackToLibrary = useCallback(() => {
    setSelectedBook(null)
    void refreshLibrary()
  }, [refreshLibrary])

  if (initializing) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#0b1120] text-slate-300">
        <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
        <p className="text-sm">Loading Sanctum…</p>
      </div>
    )
  }

  if (selectedBook) {
    return <ReaderShell book={selectedBook} onBack={handleBackToLibrary} />
  }

  return (
    <LibraryView
      books={books}
      progressMap={progressMap}
      storageStatus={storageStatus}
      importing={importing}
      importProgress={importProgress}
      lastImportResult={lastImportResult}
      onDismissImportResult={() => setLastImportResult(null)}
      onImportFiles={handleImportFiles}
      onOpenBook={setSelectedBook}
      onDeleteBook={handleDeleteBook}
    />
  )
}
