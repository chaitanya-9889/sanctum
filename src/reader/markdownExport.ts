import { sanitizeText } from '../security/sanitizer'
import type { AnnotationRecord, BookRecord, HighlightColor } from '../types/book'

export const HIGHLIGHT_COLOR_LABELS: Record<HighlightColor, string> = {
  amber: 'Amber',
  emerald: 'Emerald',
  sky: 'Sky',
  rose: 'Rose',
}

export const HIGHLIGHT_COLOR_HEX: Record<HighlightColor, string> = {
  amber: '#fbbf24',
  emerald: '#34d399',
  sky: '#38bdf8',
  rose: '#fb7185',
}

function escapeInlineMarkdown(text: string): string {
  return text.replace(/\r?\n/g, ' ').trim()
}

function formatBlockquote(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => `> ${line.trim()}`)
    .join('\n')
}

function compareAnnotations(a: AnnotationRecord, b: AnnotationRecord): number {
  if (a.page !== undefined && b.page !== undefined && a.page !== b.page) {
    return a.page - b.page
  }
  return a.createdAt - b.createdAt
}

export function formatAnnotationLocation(annotation: AnnotationRecord): string {
  const parts: string[] = []
  if (annotation.chapterTitle) {
    parts.push(sanitizeText(annotation.chapterTitle))
  }
  if (annotation.page !== undefined) {
    parts.push(`Page ${annotation.page}`)
  }
  if (parts.length === 0) {
    return annotation.cfi ? 'Saved location' : 'General'
  }
  return parts.join(' · ')
}

/**
 * Exports a book's highlights, notes, and bookmarks into clean, portable Markdown.
 */
export function exportAnnotationsToMarkdown(
  book: BookRecord,
  annotations: AnnotationRecord[],
): string {
  const safeTitle = sanitizeText(book.title) || 'Untitled Book'
  const safeAuthor = sanitizeText(book.author) || 'Unknown Author'
  const exportDate = new Date().toISOString().slice(0, 10)
  const ordered = [...annotations].sort(compareAnnotations)

  const highlightCount = ordered.filter((a) => a.type === 'highlight').length
  const noteCount = ordered.filter((a) => a.type === 'note' || Boolean(a.note?.trim())).length
  const bookmarkCount = ordered.filter((a) => a.type === 'bookmark').length

  const lines: string[] = [
    `# ${safeTitle}`,
    '',
    `- **Author:** ${safeAuthor}`,
    `- **Format:** ${book.format.toUpperCase()}`,
    `- **Exported:** ${exportDate}`,
    `- **Annotations:** ${ordered.length} (${highlightCount} highlight${highlightCount === 1 ? '' : 's'}, ${noteCount} note${noteCount === 1 ? '' : 's'}, ${bookmarkCount} bookmark${bookmarkCount === 1 ? '' : 's'})`,
    '',
    '---',
    '',
  ]

  if (ordered.length === 0) {
    lines.push('_No highlights, notes, or bookmarks recorded yet._', '')
    return lines.join('\n')
  }

  for (const item of ordered) {
    const location = formatAnnotationLocation(item)
    const colorTag =
      item.type === 'highlight' && item.color
        ? ` · ${item.color}`
        : ''
    const typeLabel = `\`[${item.type}${colorTag}]\``
    lines.push(`## ${location} — ${typeLabel}`, '')

    const safeQuote = sanitizeText(item.quote)
    if (safeQuote) {
      if (item.type === 'bookmark') {
        lines.push(`**Bookmark:** ${escapeInlineMarkdown(safeQuote)}`, '')
      } else {
        lines.push(formatBlockquote(safeQuote), '')
      }
    }

    const safeNote = sanitizeText(item.note)
    if (safeNote) {
      lines.push(`**Note:** ${escapeInlineMarkdown(safeNote)}`, '')
    }

    const dateLabel = new Date(item.createdAt).toISOString().slice(0, 10)
    lines.push(`_Saved ${dateLabel}_`, '')
  }

  return lines.join('\n')
}

export function buildMarkdownFilename(title: string): string {
  const slug = sanitizeText(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return `${slug || 'sanctum-book'}-notes.md`
}

/**
 * Triggers a client-side Markdown file download and revokes the Blob URL immediately.
 */
export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
}
