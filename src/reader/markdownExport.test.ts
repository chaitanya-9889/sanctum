import { describe, expect, it } from 'vitest'
import type { AnnotationRecord, BookRecord } from '../types/book'
import {
  buildMarkdownFilename,
  exportAnnotationsToMarkdown,
} from './markdownExport'

const sampleBook: BookRecord = {
  id: 'book-1',
  sha256: 'abc123',
  title: 'Applied Cryptography & Network Security',
  author: 'Bruce Schneier',
  format: 'epub',
  fileSize: 2048,
  fileName: 'applied-crypto.epub',
  mimeType: 'application/epub+zip',
  coverDataUrl: null,
  status: 'reading',
  addedAt: 1700000000000,
  lastOpenedAt: 1700000000000,
}

describe('exportAnnotationsToMarkdown', () => {
  it('renders book metadata header and empty state when there are no annotations', () => {
    const md = exportAnnotationsToMarkdown(sampleBook, [])
    expect(md).toContain('# Applied Cryptography & Network Security')
    expect(md).toContain('**Author:** Bruce Schneier')
    expect(md).toContain('**Format:** EPUB')
    expect(md).toContain('0 highlights, 0 notes, 0 bookmarks')
    expect(md).toContain('No highlights, notes, or bookmarks recorded yet.')
  })

  it('orders highlights, notes, and bookmarks cleanly with quotes, notes, and sanitized text', () => {
    const annotations: AnnotationRecord[] = [
      {
        id: 'a2',
        bookId: 'book-1',
        type: 'bookmark',
        page: 42,
        quote: 'Key exchange review',
        createdAt: 1700000200000,
        updatedAt: 1700000200000,
      },
      {
        id: 'a1',
        bookId: 'book-1',
        type: 'highlight',
        color: 'emerald',
        page: 12,
        chapterTitle: 'Chapter 2',
        quote: 'Security is a process, not a product.<script>alert(1)</script>',
        note: 'Core principle <b>to revisit</b>',
        createdAt: 1700000100000,
        updatedAt: 1700000100000,
      },
      {
        id: 'a3',
        bookId: 'book-1',
        type: 'note',
        page: 18,
        quote: 'Note on page 18',
        note: 'Compare with TLS 1.3 handshake',
        createdAt: 1700000150000,
        updatedAt: 1700000150000,
      },
    ]

    const md = exportAnnotationsToMarkdown(sampleBook, annotations)
    expect(md).toContain('3 (1 highlight, 2 notes, 1 bookmark)')
    expect(md).toContain('`[highlight · emerald]`')
    expect(md).toContain('> Security is a process, not a product.')
    expect(md).toContain('**Note:** Core principle to revisit')
    expect(md).toContain('**Bookmark:** Key exchange review')
    expect(md).not.toMatch(/<script/i)
    expect(md).not.toContain('<b>')

    // Ordered by page ascending: 12 -> 18 -> 42
    const idx12 = md.indexOf('Page 12')
    const idx18 = md.indexOf('Page 18')
    const idx42 = md.indexOf('Page 42')
    expect(idx12).toBeGreaterThan(-1)
    expect(idx12).toBeLessThan(idx18)
    expect(idx18).toBeLessThan(idx42)
  })
})

describe('buildMarkdownFilename', () => {
  it('builds a filesystem-safe lowercase markdown filename', () => {
    expect(buildMarkdownFilename('Zero Trust & Beyond: 2nd Ed!')).toBe(
      'zero-trust-beyond-2nd-ed-notes.md',
    )
    expect(buildMarkdownFilename('   ')).toBe('sanctum-book-notes.md')
  })
})
