import { describe, expect, it } from 'vitest'
import type { BookRecord, ReadingProgress } from '../types/book'
import {
  collectAllTags,
  computeStatusCounts,
  DEFAULT_LIBRARY_FILTER_STATE,
  filterAndSortBooks,
  formatReadingTime,
  groupBooksBySeries,
} from './libraryFilters'

function makeBook(overrides: Partial<BookRecord> & { id: string }): BookRecord {
  return {
    sha256: `hash-${overrides.id}`,
    title: `Book ${overrides.id}`,
    author: 'Author',
    format: 'epub',
    fileSize: 1024 * 1024,
    fileName: `${overrides.id}.epub`,
    mimeType: 'application/epub+zip',
    coverDataUrl: null,
    status: 'want_to_read',
    addedAt: 1000,
    lastOpenedAt: null,
    ...overrides,
  }
}

const sampleBooks: BookRecord[] = [
  makeBook({
    id: 'b1',
    title: 'Zero Trust Architecture',
    author: 'Evan Gilman',
    status: 'reading',
    addedAt: 200,
    lastOpenedAt: 900,
    estimatedMinutes: 300,
    shelves: ['sec'],
    tags: ['security', 'architecture'],
    seriesName: 'Security Core',
    seriesIndex: 2,
  }),
  makeBook({
    id: 'b2',
    title: 'Applied Cryptography',
    author: 'Bruce Schneier',
    status: 'want_to_read',
    addedAt: 300,
    lastOpenedAt: null,
    estimatedMinutes: 540,
    shelves: ['sec'],
    tags: ['crypto'],
    seriesName: 'Security Core',
    seriesIndex: 1,
  }),
  makeBook({
    id: 'b3',
    title: 'Python Quick Notes',
    author: 'Ada Lovelace',
    status: 'finished',
    addedAt: 500,
    lastOpenedAt: 700,
    estimatedMinutes: 60,
    shelves: ['ds'],
    tags: ['python', 'data'],
  }),
  makeBook({
    id: 'b4',
    title: 'Statistical Learning',
    author: 'Trevor Hastie',
    status: 'paused',
    addedAt: 400,
    lastOpenedAt: 600,
    estimatedMinutes: 240,
    shelves: ['ds'],
    tags: ['ml', 'stats'],
  }),
]

const progressMap = new Map<string, ReadingProgress>([
  [
    'b1',
    { bookId: 'b1', format: 'epub', fraction: 0.45, updatedAt: 1 },
  ],
  [
    'b3',
    { bookId: 'b3', format: 'epub', fraction: 1, updatedAt: 2 },
  ],
  [
    'b4',
    { bookId: 'b4', format: 'epub', fraction: 0.2, updatedAt: 3 },
  ],
])

describe('libraryFilters', () => {
  it('computes accurate status counts and tag list', () => {
    expect(computeStatusCounts(sampleBooks)).toEqual({
      all: 4,
      reading: 1,
      want_to_read: 1,
      finished: 1,
      paused: 1,
    })
    expect(collectAllTags(sampleBooks)).toEqual([
      'architecture',
      'crypto',
      'data',
      'ml',
      'python',
      'security',
      'stats',
    ])
  })

  it('filters by status, shelf, tag, and reading-time buckets', () => {
    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        status: 'reading',
      }).map((b) => b.id),
    ).toEqual(['b1'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        shelfId: 'sec',
      }).map((b) => b.id),
    ).toEqual(['b1', 'b2'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        tag: 'crypto',
      }).map((b) => b.id),
    ).toEqual(['b2'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        readingTime: 'quick',
      }).map((b) => b.id),
    ).toEqual(['b3'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        readingTime: 'medium',
      }).map((b) => b.id),
    ).toEqual(['b1', 'b4'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        readingTime: 'long',
      }).map((b) => b.id),
    ).toEqual(['b2'])
  })

  it('searches across title, author, series name, and tags', () => {
    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        query: 'schneier',
      }).map((b) => b.id),
    ).toEqual(['b2'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        query: 'security core',
      }).map((b) => b.id),
    ).toEqual(['b1', 'b2'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        query: 'stats',
      }).map((b) => b.id),
    ).toEqual(['b4'])
  })

  it('sorts by recently added, title, author, progress, reading time, and series order', () => {
    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        sort: 'recently_added',
      }).map((b) => b.id),
    ).toEqual(['b3', 'b4', 'b2', 'b1'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        sort: 'title_asc',
      }).map((b) => b.id),
    ).toEqual(['b2', 'b3', 'b4', 'b1'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        sort: 'author_asc',
      }).map((b) => b.id),
    ).toEqual(['b3', 'b2', 'b1', 'b4'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        sort: 'progress_desc',
      }).map((b) => b.id),
    ).toEqual(['b3', 'b1', 'b4', 'b2'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        sort: 'reading_time_asc',
      }).map((b) => b.id),
    ).toEqual(['b3', 'b4', 'b1', 'b2'])

    expect(
      filterAndSortBooks(sampleBooks, progressMap, {
        ...DEFAULT_LIBRARY_FILTER_STATE,
        sort: 'series_order',
      }).map((b) => b.id),
    ).toEqual(['b2', 'b1', 'b3', 'b4'])
  })

  it('formats reading times cleanly', () => {
    expect(formatReadingTime(45)).toBe('~45m')
    expect(formatReadingTime(120)).toBe('~2h')
    expect(formatReadingTime(260)).toBe('~4h 20m')
  })

  it('groups books by normalized seriesName ordered numerically by seriesIndex', () => {
    const groupedInput: BookRecord[] = [
      makeBook({ id: 's3', title: 'Book Ten', seriesName: 'security core', seriesIndex: 10 }),
      makeBook({ id: 's2', title: 'Book Two', seriesName: 'Security Core', seriesIndex: 2 }),
      makeBook({ id: 's0', title: 'Unnumbered', seriesName: '  Security   Core ' }),
      makeBook({ id: 's1', title: 'Book One', seriesName: 'Security Core', seriesIndex: 1 }),
      makeBook({ id: 'solo', title: 'Standalone Title' }),
    ]

    const result = groupBooksBySeries(groupedInput)
    expect(result.groups).toHaveLength(1)
    expect(result.groups[0].key).toBe('security core')
    expect(result.groups[0].books.map((b) => b.id)).toEqual([
      's1',
      's2',
      's3',
      's0',
    ])
    expect(result.standalone.map((b) => b.id)).toEqual(['solo'])
  })
})
