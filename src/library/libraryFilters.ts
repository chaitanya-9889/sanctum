import { estimateReadingMinutes } from '../storage/bookImporter'
import type { BookRecord, BookStatus, ReadingProgress } from '../types/book'
import { normalizeAuthorName } from './metadataNormalize'

export type StatusFilter = 'all' | BookStatus
export type ReadingTimeFilter = 'any' | 'quick' | 'medium' | 'long'
export type LibrarySortOption =
  | 'recently_opened'
  | 'recently_added'
  | 'title_asc'
  | 'author_asc'
  | 'progress_desc'
  | 'reading_time_asc'
  | 'series_order'

export interface LibraryFilterState {
  status: StatusFilter
  shelfId: string | null
  tag: string | null
  query: string
  readingTime: ReadingTimeFilter
  sort: LibrarySortOption
}

export const DEFAULT_LIBRARY_FILTER_STATE: LibraryFilterState = {
  status: 'all',
  shelfId: null,
  tag: null,
  query: '',
  readingTime: 'any',
  sort: 'recently_opened',
}

export const STATUS_LABELS: Record<BookStatus, string> = {
  reading: 'Reading',
  want_to_read: 'Want to Read',
  finished: 'Finished',
  paused: 'Paused / DNF',
}

export function getEffectiveReadingMinutes(
  book: BookRecord,
): number | undefined {
  return estimateReadingMinutes(book)
}

export function formatReadingTime(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes))
  if (safe < 60) return `~${safe}m`
  const hours = Math.floor(safe / 60)
  const mins = safe % 60
  return mins === 0 ? `~${hours}h` : `~${hours}h ${mins}m`
}

export function collectAllTags(books: BookRecord[]): string[] {
  const set = new Set<string>()
  for (const book of books) {
    if (!book.tags) continue
    for (const tag of book.tags) {
      const cleaned = tag.trim()
      if (cleaned) set.add(cleaned)
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

export function computeStatusCounts(
  books: BookRecord[],
): Record<StatusFilter, number> {
  const counts: Record<StatusFilter, number> = {
    all: books.length,
    reading: 0,
    want_to_read: 0,
    finished: 0,
    paused: 0,
  }
  for (const book of books) {
    counts[book.status] += 1
  }
  return counts
}

function matchesReadingTime(
  book: BookRecord,
  bucket: ReadingTimeFilter,
): boolean {
  if (bucket === 'any') return true
  const minutes = getEffectiveReadingMinutes(book)
  if (minutes === undefined) return false
  if (bucket === 'quick') return minutes < 120
  if (bucket === 'medium') return minutes >= 120 && minutes <= 360
  return minutes > 360
}

function matchesQuery(book: BookRecord, query: string): boolean {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return true
  const fields: string[] = [
    book.title,
    book.author,
    normalizeAuthorName(book.author),
    book.seriesName ?? '',
    ...(book.tags ?? []),
  ]
  return fields.some((field) => field.toLowerCase().includes(trimmed))
}

export function filterAndSortBooks(
  books: BookRecord[],
  progressMap: Map<string, ReadingProgress>,
  filters: LibraryFilterState,
): BookRecord[] {
  const filtered = books.filter((book) => {
    if (filters.status !== 'all' && book.status !== filters.status) {
      return false
    }
    if (filters.shelfId && !(book.shelves ?? []).includes(filters.shelfId)) {
      return false
    }
    if (filters.tag) {
      const target = filters.tag.toLowerCase()
      const hasTag = (book.tags ?? []).some(
        (tag) => tag.trim().toLowerCase() === target,
      )
      if (!hasTag) return false
    }
    if (!matchesReadingTime(book, filters.readingTime)) {
      return false
    }
    if (!matchesQuery(book, filters.query)) {
      return false
    }
    return true
  })

  const sorted = [...filtered]
  sorted.sort((a, b) => {
    switch (filters.sort) {
      case 'recently_opened': {
        const diff = (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt)
        return diff !== 0 ? diff : a.title.localeCompare(b.title)
      }
      case 'recently_added': {
        const diff = b.addedAt - a.addedAt
        return diff !== 0 ? diff : a.title.localeCompare(b.title)
      }
      case 'title_asc':
        return a.title.localeCompare(b.title)
      case 'author_asc': {
        const diff = normalizeAuthorName(a.author).localeCompare(
          normalizeAuthorName(b.author),
        )
        return diff !== 0 ? diff : a.title.localeCompare(b.title)
      }
      case 'progress_desc': {
        const pa = progressMap.get(a.id)?.fraction ?? 0
        const pb = progressMap.get(b.id)?.fraction ?? 0
        if (pb !== pa) return pb - pa
        return a.title.localeCompare(b.title)
      }
      case 'reading_time_asc': {
        const ma = getEffectiveReadingMinutes(a) ?? Number.POSITIVE_INFINITY
        const mb = getEffectiveReadingMinutes(b) ?? Number.POSITIVE_INFINITY
        if (ma !== mb) return ma - mb
        return a.title.localeCompare(b.title)
      }
      case 'series_order': {
        const sa = a.seriesName?.trim() ?? ''
        const sb = b.seriesName?.trim() ?? ''
        if (sa && !sb) return -1
        if (!sa && sb) return 1
        if (sa && sb) {
          const seriesDiff = sa.localeCompare(sb)
          if (seriesDiff !== 0) return seriesDiff
          const ia = a.seriesIndex ?? Number.POSITIVE_INFINITY
          const ib = b.seriesIndex ?? Number.POSITIVE_INFINITY
          if (ia !== ib) return ia - ib
        }
        return a.title.localeCompare(b.title)
      }
    }
  })

  return sorted
}

export interface SeriesGroup {
  key: string
  name: string
  books: BookRecord[]
}

export interface GroupedLibraryBooks {
  groups: SeriesGroup[]
  standalone: BookRecord[]
}

/**
 * Groups books by normalized series name (case-insensitive, trimmed),
 * ordering each series numerically by seriesIndex (missing indices last)
 * and returning standalone books separately.
 */
export function groupBooksBySeries(books: BookRecord[]): GroupedLibraryBooks {
  const map = new Map<string, { name: string; books: BookRecord[] }>()
  const standalone: BookRecord[] = []

  for (const book of books) {
    const rawSeries = book.seriesName?.replace(/\s+/g, ' ').trim() ?? ''
    if (!rawSeries) {
      standalone.push(book)
      continue
    }
    const key = rawSeries.toLowerCase()
    const existing = map.get(key)
    if (existing) {
      existing.books.push(book)
    } else {
      map.set(key, { name: rawSeries, books: [book] })
    }
  }

  const groups: SeriesGroup[] = Array.from(map.entries())
    .map(([key, value]) => ({
      key,
      name: value.name,
      books: [...value.books].sort((a, b) => {
        const ia =
          typeof a.seriesIndex === 'number' && Number.isFinite(a.seriesIndex)
            ? a.seriesIndex
            : Number.POSITIVE_INFINITY
        const ib =
          typeof b.seriesIndex === 'number' && Number.isFinite(b.seriesIndex)
            ? b.seriesIndex
            : Number.POSITIVE_INFINITY
        if (ia !== ib) return ia - ib
        return a.title.localeCompare(b.title)
      }),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return { groups, standalone }
}
