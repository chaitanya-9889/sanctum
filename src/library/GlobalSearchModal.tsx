import {
  BookOpen,
  Database,
  Highlighter,
  Loader2,
  Search,
  TextSearch,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  searchLibraryEntries,
  splitTextByRanges,
  type LibrarySearchResult,
} from '../search/searchEngine'
import {
  indexBooksBatch,
  type BatchIndexProgress,
} from '../search/textIndexer'
import {
  listAllAnnotations,
  listAllSearchIndexes,
} from '../storage/db'
import type {
  AnnotationRecord,
  BookRecord,
  PendingJumpTarget,
  SearchIndexEntry,
} from '../types/book'

interface GlobalSearchModalProps {
  books: BookRecord[]
  onSelectResult: (book: BookRecord, target: PendingJumpTarget) => void
  onClose: () => void
}

function HighlightedSnippet({
  text,
  ranges,
}: {
  text: string
  ranges: Array<[number, number]>
}) {
  const segments = splitTextByRanges(text, ranges)
  return (
    <>
      {segments.map((seg, i) =>
        seg.highlighted ? (
          <mark
            key={i}
            className="rounded bg-amber-400/30 px-0.5 text-amber-100"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  )
}

export function GlobalSearchModal({
  books,
  onSelectResult,
  onClose,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState('')
  const [indexes, setIndexes] = useState<SearchIndexEntry[]>([])
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>([])
  const [loadingData, setLoadingData] = useState(true)
  const [indexing, setIndexing] = useState(false)
  const [indexProgress, setIndexProgress] =
    useState<BatchIndexProgress | null>(null)
  const [indexNote, setIndexNote] = useState<string | null>(null)
  const cancelRef = useRef(false)

  const reloadSearchData = useCallback(async () => {
    const [loadedIndexes, loadedAnnotations] = await Promise.all([
      listAllSearchIndexes(),
      listAllAnnotations(),
    ])
    setIndexes(loadedIndexes)
    setAnnotations(loadedAnnotations)
    setLoadingData(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const [loadedIndexes, loadedAnnotations] = await Promise.all([
        listAllSearchIndexes(),
        listAllAnnotations(),
      ])
      if (cancelled) return
      setIndexes(loadedIndexes)
      setAnnotations(loadedAnnotations)
      setLoadingData(false)
    }
    void load()
    return () => {
      cancelled = true
      cancelRef.current = true
    }
  }, [])

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [onClose])

  const indexedIds = useMemo(
    () => new Set(indexes.map((entry) => entry.bookId)),
    [indexes],
  )
  const unindexedBooks = useMemo(
    () => books.filter((book) => !indexedIds.has(book.id)),
    [books, indexedIds],
  )

  const results = useMemo(
    () => searchLibraryEntries(query, books, indexes, annotations),
    [annotations, books, indexes, query],
  )

  const bookMap = useMemo(
    () => new Map(books.map((book) => [book.id, book])),
    [books],
  )

  const handleIndexUnindexed = async () => {
    if (indexing || unindexedBooks.length === 0) return
    cancelRef.current = false
    setIndexing(true)
    setIndexNote(null)
    try {
      const summary = await indexBooksBatch(
        unindexedBooks,
        (progress) => setIndexProgress(progress),
        () => cancelRef.current,
      )
      await reloadSearchData()
      const parts: string[] = [`Indexed ${summary.indexedCount}`]
      if (summary.skippedPermission > 0) {
        parts.push(
          `skipped ${summary.skippedPermission} linked book${summary.skippedPermission === 1 ? '' : 's'} needing folder access`,
        )
      }
      if (summary.failedCount > 0) {
        parts.push(`${summary.failedCount} failed`)
      }
      setIndexNote(parts.join(' · '))
    } finally {
      setIndexing(false)
      setIndexProgress(null)
    }
  }

  const handlePickResult = (result: LibrarySearchResult) => {
    const book = bookMap.get(result.bookId)
    if (!book) return
    onSelectResult(book, {
      cfi: result.cfi,
      href: result.href,
      page: result.page,
      query: result.kind === 'text' ? query.trim() : undefined,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/80 p-4 pt-[8vh] backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Search library"
    >
      <button
        type="button"
        aria-label="Close search dialog"
        onClick={onClose}
        className="absolute inset-0 cursor-default"
      />

      <div className="relative z-10 flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-slate-800 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-sky-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search books, highlights, notes, and indexed text…"
            autoFocus
            className="flex-1 bg-transparent text-sm text-slate-100 placeholder:text-slate-500 outline-none"
          />
          <kbd className="hidden rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[10px] text-slate-400 sm:inline">
            Esc
          </kbd>
          <button
            type="button"
            aria-label="Close search modal"
            onClick={onClose}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/60 px-4 py-2 text-xs">
          <div className="flex items-center gap-2 text-slate-400">
            <Database className="h-3.5 w-3.5 text-sky-400" />
            <span>
              <strong className="font-medium text-slate-200">
                {books.length - unindexedBooks.length}
              </strong>{' '}
              of{' '}
              <strong className="font-medium text-slate-200">
                {books.length}
              </strong>{' '}
              books indexed for full-text search
            </span>
          </div>

          {indexing ? (
            <button
              type="button"
              onClick={() => {
                cancelRef.current = true
              }}
              className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
            >
              Stop indexing
            </button>
          ) : unindexedBooks.length > 0 ? (
            <button
              type="button"
              onClick={() => void handleIndexUnindexed()}
              className="rounded-md bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-sky-400"
            >
              Index {unindexedBooks.length} unindexed book
              {unindexedBooks.length === 1 ? '' : 's'}
            </button>
          ) : null}
        </div>

        {indexing && indexProgress && (
          <div className="space-y-1.5 border-b border-slate-800 bg-sky-950/25 px-4 py-2.5 text-xs text-sky-100">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex min-w-0 items-center gap-2 truncate">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-sky-400" />
                Indexing {indexProgress.current} of {indexProgress.total}:{' '}
                <strong className="truncate font-medium">
                  {indexProgress.bookTitle}
                </strong>
              </span>
              <span className="tabular-nums text-sky-300">
                {indexProgress.total > 0
                  ? `${Math.round((indexProgress.current / indexProgress.total) * 100)}%`
                  : '0%'}
              </span>
            </div>
            <div className="h-1 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-sky-400 transition-[width] duration-150"
                style={{
                  width: `${
                    indexProgress.total > 0
                      ? Math.round(
                          (indexProgress.current / indexProgress.total) * 100,
                        )
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {indexNote && !indexing && (
          <div className="border-b border-slate-800 bg-emerald-950/25 px-4 py-2 text-xs text-emerald-200">
            {indexNote}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-3">
          {loadingData ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
              Loading search index…
            </div>
          ) : !query.trim() ? (
            <p className="py-12 text-center text-xs text-slate-500">
              Type keywords to search across all titles, authors, highlights,
              notes, and indexed book text.
            </p>
          ) : results.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">
              No matches found for &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {results.map((result) => {
                const Icon =
                  result.kind === 'annotation'
                    ? Highlighter
                    : result.kind === 'text'
                      ? TextSearch
                      : BookOpen
                return (
                  <li key={result.id}>
                    <button
                      type="button"
                      onClick={() => handlePickResult(result)}
                      className="w-full rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-left transition-colors hover:border-sky-500/40 hover:bg-slate-950"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <Icon className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                          <span className="truncate text-xs font-semibold text-slate-100">
                            {result.bookTitle}
                          </span>
                          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9px] uppercase text-slate-400">
                            {result.format}
                          </span>
                        </div>
                        <span className="shrink-0 truncate text-[10px] text-sky-300/90">
                          {result.locationLabel}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-300">
                        <HighlightedSnippet
                          text={result.snippet}
                          ranges={result.highlightRanges}
                        />
                      </p>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
