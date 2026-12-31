import { describe, expect, it } from 'vitest'
import type {
  AnnotationRecord,
  BookRecord,
  SearchIndexEntry,
} from '../types/book'
import { searchLibraryEntries, splitTextByRanges } from './searchEngine'

const books: BookRecord[] = [
  {
    id: 'b1',
    sha256: 'h1',
    title: 'Zero Trust Networks',
    author: 'Evan Gilman',
    format: 'epub',
    fileSize: 1000,
    fileName: 'zt.epub',
    mimeType: 'application/epub+zip',
    coverDataUrl: null,
    status: 'reading',
    addedAt: 1,
    lastOpenedAt: 2,
    seriesName: 'Security Architecture',
    tags: ['security', 'identity'],
  },
  {
    id: 'b2',
    sha256: 'h2',
    title: 'Deep Learning Foundations',
    author: 'Ian Goodfellow',
    format: 'pdf',
    fileSize: 2000,
    fileName: 'dl.pdf',
    mimeType: 'application/pdf',
    coverDataUrl: null,
    status: 'want_to_read',
    addedAt: 3,
    lastOpenedAt: null,
  },
]

const annotations: AnnotationRecord[] = [
  {
    id: 'ann1',
    bookId: 'b1',
    type: 'highlight',
    color: 'sky',
    cfi: 'epubcfi(/6/4!/2)',
    chapterTitle: 'Chapter 3',
    quote: 'Mutual TLS authentication verifies both endpoints with cryptographic identity.',
    note: 'Important zero trust invariant',
    createdAt: 10,
    updatedAt: 10,
  },
]

const indexes: SearchIndexEntry[] = [
  {
    bookId: 'b2',
    updatedAt: 20,
    chunkCount: 1,
    chunks: [
      {
        index: 14,
        label: 'Page 15',
        page: 15,
        text: 'Gradient descent optimizes differentiable loss functions by updating parameters using backpropagation and mutual information bounds.',
      },
    ],
  },
]

describe('searchLibraryEntries', () => {
  it('returns empty list for blank queries', () => {
    expect(searchLibraryEntries('   ', books, indexes, annotations)).toEqual([])
  })

  it('matches across metadata, annotations, and full-text chunks with multi-term AND logic', () => {
    const results = searchLibraryEntries('mutual', books, indexes, annotations)
    expect(results.map((r) => r.kind)).toEqual(['annotation', 'text'])
    expect(results[0].bookId).toBe('b1')
    expect(results[0].cfi).toBe('epubcfi(/6/4!/2)')
    expect(results[1].bookId).toBe('b2')
    expect(results[1].page).toBe(15)

    // Multi-term query requiring both tokens in the same target
    const narrow = searchLibraryEntries(
      'backpropagation bounds',
      books,
      indexes,
      annotations,
    )
    expect(narrow).toHaveLength(1)
    expect(narrow[0].bookId).toBe('b2')
    expect(narrow[0].locationLabel).toBe('Page 15')
  })

  it('ranks metadata title matches above annotation and body matches', () => {
    const ranked = searchLibraryEntries(
      'zero trust',
      books,
      indexes,
      annotations,
    )
    expect(ranked[0].kind).toBe('metadata')
    expect(ranked[0].bookId).toBe('b1')
    expect(ranked[1].kind).toBe('annotation')
    expect(ranked[1].bookId).toBe('b1')
  })

  it('produces accurate snippet bounds and highlight offsets', () => {
    const [hit] = searchLibraryEntries(
      'backpropagation',
      books,
      indexes,
      annotations,
    )
    expect(hit).toBeDefined()
    expect(hit.highlightRanges.length).toBeGreaterThan(0)
    const [start, end] = hit.highlightRanges[0]
    expect(hit.snippet.slice(start, end).toLowerCase()).toBe('backpropagation')
  })
})

describe('splitTextByRanges', () => {
  it('splits text into alternating plain and highlighted segments safely', () => {
    const segments = splitTextByRanges('alpha beta gamma', [
      [0, 5],
      [11, 16],
    ])
    expect(segments).toEqual([
      { text: 'alpha', highlighted: true },
      { text: ' beta ', highlighted: false },
      { text: 'gamma', highlighted: true },
    ])
  })
})
