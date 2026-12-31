import type { BookFormat, BookRecord, BookStatus, ReadingProgress } from '../types/book'

const AUTHOR_SUFFIX_RE =
  /^(?:jr\.?|sr\.?|ii|iii|iv|v|phd|ph\.d\.?|md|m\.d\.?|esq\.?|dds|d\.d\.s\.?|obe|cbe|mbe)$/i

function normalizeSingleAuthor(segment: string): string {
  const cleaned = segment.replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  if (!cleaned.includes(',')) return cleaned

  const parts = cleaned
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)

  if (parts.length === 2) {
    const [left, right] = parts
    // Preserve trailing suffixes like "Martin Luther King, Jr."
    if (AUTHOR_SUFFIX_RE.test(right)) {
      return `${left}, ${right}`
    }
    // Avoid flipping comma-separated co-authors like "John Smith, Jane Doe"
    const leftWords = left.split(/\s+/).length
    const rightWords = right.split(/\s+/).length
    if (leftWords >= 2 && rightWords >= 2) {
      return cleaned
    }
    return `${right} ${left}`.replace(/\s+/g, ' ').trim()
  }

  if (parts.length === 3 && AUTHOR_SUFFIX_RE.test(parts[2])) {
    // Handle "King, Stephen, Jr." -> "Stephen King, Jr."
    return `${parts[1]} ${parts[0]}, ${parts[2]}`.replace(/\s+/g, ' ').trim()
  }

  return cleaned
}

/**
 * Normalizes author names from inverted "Last, First" format into "First Last"
 * while preserving suffixes (Jr., Sr., III, PhD) and multi-author lists
 * separated by ";" or " & ".
 */
export function normalizeAuthorName(raw: string): string {
  const trimmed = raw.replace(/\s+/g, ' ').trim()
  if (!trimmed) return ''

  if (trimmed.includes(';')) {
    return trimmed
      .split(';')
      .map(normalizeSingleAuthor)
      .filter(Boolean)
      .join('; ')
  }

  if (trimmed.includes(' & ')) {
    return trimmed
      .split(' & ')
      .map(normalizeSingleAuthor)
      .filter(Boolean)
      .join(' & ')
  }

  return normalizeSingleAuthor(trimmed)
}

export interface SplitTitleResult {
  title: string
  subtitle: string | null
}

/**
 * Splits long colon-delimited titles (e.g. "The Housemaid: An absolutely...")
 * into a clean main title and optional subtitle when the prefix is meaningful
 * (>= 3 characters) and the colon is not part of a numeric ratio or time.
 */
export function splitTitleSubtitle(raw: string): SplitTitleResult {
  const trimmed = raw.replace(/\s+/g, ' ').trim()
  if (!trimmed) return { title: 'Untitled Book', subtitle: null }

  const colonIdx = trimmed.indexOf(':')
  if (colonIdx === -1) return { title: trimmed, subtitle: null }

  const prevChar = trimmed[colonIdx - 1] ?? ''
  const nextChar = trimmed[colonIdx + 1] ?? ''
  if (/\d/.test(prevChar) && /\d/.test(nextChar)) {
    return { title: trimmed, subtitle: null }
  }

  const mainTitle = trimmed.slice(0, colonIdx).trim()
  const subtitle = trimmed.slice(colonIdx + 1).trim()
  if (mainTitle.length < 3 || !subtitle) {
    return { title: trimmed, subtitle: null }
  }

  return { title: mainTitle, subtitle }
}

/**
 * Determines whether progress warrants auto-promoting a book's status to
 * 'reading'. Never overwrites explicit 'paused', 'finished', or 'reading'.
 */
export function shouldAutoPromoteToReading(
  currentStatus: BookStatus | undefined,
  format: BookFormat,
  progress: Pick<ReadingProgress, 'fraction' | 'page'> | undefined,
): boolean {
  if (!progress) return false
  if (currentStatus && currentStatus !== 'want_to_read') return false
  if (format === 'pdf') {
    return (progress.page ?? 0) > 1
  }
  return progress.fraction > 0
}

/**
 * Resolves the next status when progress changes, promoting only
 * 'want_to_read' (or unset) books to 'reading'.
 */
export function resolveAutoReadingStatus(
  currentStatus: BookStatus | undefined,
  format: BookFormat,
  progress: Pick<ReadingProgress, 'fraction' | 'page'> | undefined,
): BookStatus {
  if (shouldAutoPromoteToReading(currentStatus, format, progress)) {
    return 'reading'
  }
  return currentStatus ?? 'want_to_read'
}

export function getBookMetadataBackfillPatch(
  book: BookRecord,
  progress: ReadingProgress | undefined,
): { status?: BookStatus; author?: string } | null {
  const patch: { status?: BookStatus; author?: string } = {}
  if (shouldAutoPromoteToReading(book.status, book.format, progress)) {
    patch.status = 'reading'
  }
  const normalizedAuthor = normalizeAuthorName(book.author)
  if (normalizedAuthor && normalizedAuthor !== book.author) {
    patch.author = normalizedAuthor
  }
  return patch.status || patch.author ? patch : null
}
