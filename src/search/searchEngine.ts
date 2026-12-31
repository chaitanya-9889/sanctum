import type {
  AnnotationRecord,
  BookRecord,
  SearchIndexEntry,
} from '../types/book'

export type TextMatchRange = [number, number]

export type LibrarySearchHitKind = 'metadata' | 'annotation' | 'text'

export interface LibrarySearchResult {
  id: string
  bookId: string
  bookTitle: string
  bookAuthor: string
  format: BookRecord['format']
  kind: LibrarySearchHitKind
  locationLabel: string
  snippet: string
  highlightRanges: TextMatchRange[]
  score: number
  cfi?: string
  href?: string
  page?: number
}

export interface TextSegment {
  text: string
  highlighted: boolean
}

const SNIPPET_RADIUS = 72
const MAX_RESULTS_PER_BOOK = 5
const MAX_TOTAL_RESULTS = 80

export function tokenizeQuery(query: string): string[] {
  const seen = new Set<string>()
  const tokens: string[] = []
  for (const part of query.toLowerCase().trim().split(/\s+/)) {
    if (part && !seen.has(part)) {
      seen.add(part)
      tokens.push(part)
    }
  }
  return tokens
}

function mergeRanges(ranges: TextMatchRange[]): TextMatchRange[] {
  if (ranges.length <= 1) return ranges
  const sorted = [...ranges].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: TextMatchRange[] = [sorted[0]]
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = merged[merged.length - 1]
    const curr = sorted[i]
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1])
    } else {
      merged.push(curr)
    }
  }
  return merged
}

function findTermRanges(text: string, terms: string[]): TextMatchRange[] {
  const lower = text.toLowerCase()
  const ranges: TextMatchRange[] = []
  for (const term of terms) {
    let from = 0
    while (from < lower.length) {
      const idx = lower.indexOf(term, from)
      if (idx === -1) break
      ranges.push([idx, idx + term.length])
      from = idx + term.length
    }
  }
  return mergeRanges(ranges)
}

function matchesAllTerms(text: string, terms: string[]): boolean {
  const lower = text.toLowerCase()
  return terms.every((term) => lower.includes(term))
}

function buildSnippet(
  text: string,
  terms: string[],
  radius = SNIPPET_RADIUS,
): { snippet: string; highlightRanges: TextMatchRange[] } {
  const allRanges = findTermRanges(text, terms)
  if (allRanges.length === 0) {
    const clipped = text.length > radius * 2 ? `${text.slice(0, radius * 2)}…` : text
    return { snippet: clipped, highlightRanges: [] }
  }

  const [firstStart, firstEnd] = allRanges[0]
  const rawStart = Math.max(0, firstStart - radius)
  const rawEnd = Math.min(text.length, Math.max(firstEnd + radius, rawStart + radius * 2))

  const prefixEllipsis = rawStart > 0 ? '…' : ''
  const suffixEllipsis = rawEnd < text.length ? '…' : ''
  const slice = text.slice(rawStart, rawEnd)
  const snippet = `${prefixEllipsis}${slice}${suffixEllipsis}`
  const offsetShift = prefixEllipsis.length - rawStart

  const snippetRanges: TextMatchRange[] = []
  for (const [start, end] of allRanges) {
    if (end <= rawStart || start >= rawEnd) continue
    snippetRanges.push([
      Math.max(prefixEllipsis.length, start + offsetShift),
      Math.min(prefixEllipsis.length + slice.length, end + offsetShift),
    ])
  }

  return { snippet, highlightRanges: mergeRanges(snippetRanges) }
}

/**
 * Safely splits plain text into highlighted / normal segments for React rendering.
 */
export function splitTextByRanges(
  text: string,
  ranges: TextMatchRange[],
): TextSegment[] {
  if (!text) return []
  const merged = mergeRanges(
    ranges.filter(([s, e]) => s >= 0 && e > s && s < text.length),
  )
  if (merged.length === 0) {
    return [{ text, highlighted: false }]
  }

  const segments: TextSegment[] = []
  let cursor = 0
  for (const [rawStart, rawEnd] of merged) {
    const start = Math.max(cursor, rawStart)
    const end = Math.min(text.length, rawEnd)
    if (start > cursor) {
      segments.push({ text: text.slice(cursor, start), highlighted: false })
    }
    if (end > start) {
      segments.push({ text: text.slice(start, end), highlighted: true })
    }
    cursor = Math.max(cursor, end)
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), highlighted: false })
  }
  return segments
}

/**
 * Searches across book metadata, annotations/notes, and indexed full-text chunks.
 * All terms must match within the target record/chunk; results are ranked by relevance.
 */
export function searchLibraryEntries(
  query: string,
  books: BookRecord[],
  indexes: SearchIndexEntry[],
  annotations: AnnotationRecord[],
): LibrarySearchResult[] {
  const terms = tokenizeQuery(query)
  if (terms.length === 0) return []

  const bookMap = new Map(books.map((book) => [book.id, book]))
  const results: LibrarySearchResult[] = []

  // 1. Metadata hits (highest priority)
  for (const book of books) {
    const metaText = [
      book.title,
      book.author,
      book.seriesName ?? '',
      ...(book.tags ?? []),
    ]
      .filter(Boolean)
      .join(' · ')

    if (!matchesAllTerms(metaText, terms)) continue

    const titleLower = book.title.toLowerCase()
    const titleBoost = terms.every((t) => titleLower.includes(t)) ? 40 : 0
    const { snippet, highlightRanges } = buildSnippet(metaText, terms, 90)
    results.push({
      id: `meta-${book.id}`,
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor: book.author,
      format: book.format,
      kind: 'metadata',
      locationLabel: 'Library metadata',
      snippet,
      highlightRanges,
      score: 100 + titleBoost,
    })
  }

  // 2. Annotation / note hits
  const annotationHitsByBook = new Map<string, number>()
  for (const ann of annotations) {
    const book = bookMap.get(ann.bookId)
    if (!book) continue
    const count = annotationHitsByBook.get(book.id) ?? 0
    if (count >= MAX_RESULTS_PER_BOOK) continue

    const combined = [ann.quote, ann.note ?? '', ann.chapterTitle ?? '']
      .filter(Boolean)
      .join(' — ')
    if (!matchesAllTerms(combined, terms)) continue

    const { snippet, highlightRanges } = buildSnippet(combined, terms)
    const locationLabel = ann.chapterTitle
      ? `${ann.chapterTitle}${ann.page !== undefined ? ` · p. ${ann.page}` : ''}`
      : ann.page !== undefined
        ? `Page ${ann.page}`
        : ann.type

    annotationHitsByBook.set(book.id, count + 1)
    results.push({
      id: `ann-${ann.id}`,
      bookId: book.id,
      bookTitle: book.title,
      bookAuthor: book.author,
      format: book.format,
      kind: 'annotation',
      locationLabel,
      snippet,
      highlightRanges,
      score: 80 + highlightRanges.length * 2,
      cfi: ann.cfi,
      page: ann.page,
    })
  }

  // 3. Full-text index chunk hits
  for (const entry of indexes) {
    const book = bookMap.get(entry.bookId)
    if (!book) continue

    let bookHits = 0
    for (const chunk of entry.chunks) {
      if (bookHits >= MAX_RESULTS_PER_BOOK) break
      const searchable = `${chunk.label} ${chunk.text}`
      if (!matchesAllTerms(searchable, terms)) continue

      const bodyRanges = findTermRanges(chunk.text, terms)
      const { snippet, highlightRanges } =
        bodyRanges.length > 0
          ? buildSnippet(chunk.text, terms)
          : buildSnippet(searchable, terms)

      bookHits += 1
      results.push({
        id: `txt-${book.id}-${chunk.index}`,
        bookId: book.id,
        bookTitle: book.title,
        bookAuthor: book.author,
        format: book.format,
        kind: 'text',
        locationLabel:
          chunk.label ||
          (chunk.page !== undefined ? `Page ${chunk.page}` : `Section ${chunk.index + 1}`),
        snippet,
        highlightRanges,
        score: 40 + Math.min(20, bodyRanges.length * 3),
        href: chunk.href,
        page: chunk.page,
      })
    }
  }

  results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    const titleDiff = a.bookTitle.localeCompare(b.bookTitle)
    return titleDiff !== 0 ? titleDiff : a.id.localeCompare(b.id)
  })

  return results.slice(0, MAX_TOTAL_RESULTS)
}
