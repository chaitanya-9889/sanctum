import { describe, expect, it } from 'vitest'
import type { BookRecord, ReadingProgress } from '../types/book'
import {
  getBookMetadataBackfillPatch,
  normalizeAuthorName,
  parseFilenameMetadata,
  resolveAutoReadingStatus,
  shouldAutoPromoteToReading,
  splitTitleSubtitle,
} from './metadataNormalize'

function makeBook(overrides: Partial<BookRecord> = {}): BookRecord {
  return {
    id: 'book-1',
    sha256: 'hash-1',
    title: 'Sample Book',
    author: 'Author Name',
    format: 'epub',
    fileSize: 1024,
    fileName: 'sample.epub',
    mimeType: 'application/epub+zip',
    coverDataUrl: null,
    status: 'want_to_read',
    addedAt: 1000,
    lastOpenedAt: null,
    ...overrides,
  }
}

describe('metadataNormalize', () => {
  describe('normalizeAuthorName', () => {
    it('flips inverted "Last, First" names to "First Last"', () => {
      expect(normalizeAuthorName('McFadden, Freida')).toBe('Freida McFadden')
      expect(normalizeAuthorName('  Christie,   Agatha ')).toBe('Agatha Christie')
    })

    it('keeps normal "First Last" names untouched', () => {
      expect(normalizeAuthorName('Freida McFadden')).toBe('Freida McFadden')
      expect(normalizeAuthorName('Unknown Author')).toBe('Unknown Author')
    })

    it('preserves trailing suffixes (Jr., Sr., III, PhD)', () => {
      expect(normalizeAuthorName('Martin Luther King, Jr.')).toBe(
        'Martin Luther King, Jr.',
      )
      expect(normalizeAuthorName('King, Stephen, Jr.')).toBe('Stephen King, Jr.')
      expect(normalizeAuthorName('Smith, Jane, PhD')).toBe('Jane Smith, PhD')
      expect(normalizeAuthorName('Doe, John, III')).toBe('John Doe, III')
    })

    it('normalizes multi-author lists separated by ";" or " & " without breaking comma co-authors', () => {
      expect(normalizeAuthorName('McFadden, Freida; King, Stephen')).toBe(
        'Freida McFadden; Stephen King',
      )
      expect(normalizeAuthorName('Smith, John & Doe, Jane')).toBe(
        'John Smith & Jane Doe',
      )
      expect(normalizeAuthorName('John Smith, Jane Doe')).toBe(
        'John Smith, Jane Doe',
      )
    })
  })

  describe('splitTitleSubtitle', () => {
    it('splits long colon-delimited titles into main title and subtitle', () => {
      expect(
        splitTitleSubtitle(
          'The Housemaid: An absolutely addictive psychological thriller',
        ),
      ).toEqual({
        title: 'The Housemaid',
        subtitle: 'An absolutely addictive psychological thriller',
      })
    })

    it('does not split short prefixes, numeric times, or titles without colons', () => {
      expect(splitTitleSubtitle('Dune')).toEqual({
        title: 'Dune',
        subtitle: null,
      })
      expect(splitTitleSubtitle('C: A Language')).toEqual({
        title: 'C: A Language',
        subtitle: null,
      })
      expect(splitTitleSubtitle('12:30 from Croydon')).toEqual({
        title: '12:30 from Croydon',
        subtitle: null,
      })
    })
  })

  describe('parseFilenameMetadata', () => {
    it('parses hyphenated and underscored "by <author>" filenames with smart title casing', () => {
      expect(
        parseFilenameMetadata('the-psychology-of-money-by-morgan-housel.epub'),
      ).toEqual({
        title: 'The Psychology of Money',
        author: 'Morgan Housel',
      })
      expect(
        parseFilenameMetadata('atomic_habits_by_james_clear.pdf'),
      ).toEqual({
        title: 'Atomic Habits',
        author: 'James Clear',
      })
      expect(
        parseFilenameMetadata('THE-MYTHICAL-MAN-MONTH-BY-FRED-BROOKS.EPUB'),
      ).toEqual({
        title: 'The Mythical Man Month',
        author: 'Fred Brooks',
      })
    })

    it('splits on the last " by " separator when the title contains "by"', () => {
      expect(
        parseFilenameMetadata('step-by-step-guide-by-jane-doe.epub'),
      ).toEqual({
        title: 'Step by Step Guide',
        author: 'Jane Doe',
      })
      const leadingBy = parseFilenameMetadata('by-the-river.pdf')
      expect(leadingBy.title).toBe('By the River')
      expect(leadingBy.author).toBeUndefined()
    })

    it('returns undefined author when no " by " separator exists', () => {
      const parsed = parseFilenameMetadata('deep-work.pdf')
      expect(parsed.title).toBe('Deep Work')
      expect(parsed.author).toBeUndefined()
    })

    it('preserves intentional mixed-case titles and authors', () => {
      expect(
        parseFilenameMetadata('iOS Programming by Matt Neuburg.epub'),
      ).toEqual({
        title: 'iOS Programming',
        author: 'Matt Neuburg',
      })
    })

    it('normalizes parsed author names and strips only supported book extensions', () => {
      expect(
        parseFilenameMetadata('dr.jekyll-by-stevenson, robert.epub'),
      ).toEqual({
        title: 'Dr.jekyll',
        author: 'Robert Stevenson',
      })
    })
  })

  describe('auto-reading status promotion', () => {
    it('promotes want_to_read or unset EPUB/foliate books when fraction > 0', () => {
      expect(
        shouldAutoPromoteToReading('want_to_read', 'epub', { fraction: 0.05 }),
      ).toBe(true)
      expect(
        shouldAutoPromoteToReading(undefined, 'epub', { fraction: 0.01 }),
      ).toBe(true)
      expect(
        shouldAutoPromoteToReading('want_to_read', 'epub', { fraction: 0 }),
      ).toBe(false)
      expect(
        resolveAutoReadingStatus('want_to_read', 'epub', { fraction: 0.1 }),
      ).toBe('reading')
    })

    it('requires page > 1 for PDF auto-promotion', () => {
      expect(
        shouldAutoPromoteToReading('want_to_read', 'pdf', {
          fraction: 0.01,
          page: 1,
        }),
      ).toBe(false)
      expect(
        shouldAutoPromoteToReading('want_to_read', 'pdf', {
          fraction: 0.02,
          page: 2,
        }),
      ).toBe(true)
    })

    it('strictly preserves paused and finished statuses', () => {
      expect(
        shouldAutoPromoteToReading('paused', 'epub', { fraction: 0.4 }),
      ).toBe(false)
      expect(
        shouldAutoPromoteToReading('finished', 'epub', { fraction: 1 }),
      ).toBe(false)
      expect(
        resolveAutoReadingStatus('paused', 'pdf', { fraction: 0.5, page: 50 }),
      ).toBe('paused')
      expect(
        resolveAutoReadingStatus('finished', 'pdf', { fraction: 1, page: 100 }),
      ).toBe('finished')
    })

    it('builds combined status + author backfill patch idempotently', () => {
      const progress: ReadingProgress = {
        bookId: 'book-1',
        format: 'epub',
        fraction: 0.12,
        updatedAt: 2000,
      }
      expect(
        getBookMetadataBackfillPatch(
          makeBook({ author: 'McFadden, Freida', status: 'want_to_read' }),
          progress,
        ),
      ).toEqual({ status: 'reading', author: 'Freida McFadden' })

      expect(
        getBookMetadataBackfillPatch(
          makeBook({ author: 'Freida McFadden', status: 'reading' }),
          progress,
        ),
      ).toBeNull()
    })
  })
})
