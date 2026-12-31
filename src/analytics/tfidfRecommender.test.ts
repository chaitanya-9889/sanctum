import { describe, expect, it } from 'vitest'
import type { BookRecord } from '../types/book'
import { findSimilarBooks, tokenizeText } from './tfidfRecommender'

function makeBook(
  id: string,
  title: string,
  author: string,
  tags: string[],
  description: string,
): BookRecord {
  return {
    id,
    sha256: `hash-${id}`,
    title,
    author,
    format: 'epub',
    fileSize: 100_000,
    fileName: `${id}.epub`,
    mimeType: 'application/epub+zip',
    coverDataUrl: null,
    status: 'want_to_read',
    addedAt: 1000,
    lastOpenedAt: null,
    tags,
    description,
  }
}

describe('tfidfRecommender', () => {
  it('filters stopwords, short tokens, punctuation, and normalizes suffixes', () => {
    const tokens = tokenizeText('The detectives were investigating mysteries in 1939!!')
    expect(tokens).not.toContain('the')
    expect(tokens).not.toContain('were')
    expect(tokens).not.toContain('1939')
    expect(tokens).toContain('detective')
    expect(tokens).toContain('investigat')
    expect(tokens).toContain('mystery')
  })

  it('ranks topically related books higher with explainable sharedTerms', () => {
    const books = [
      makeBook(
        'm1',
        'Murder on the Express',
        'Elena Vance',
        ['mystery', 'detective', 'alibi'],
        'A classic locked-room detective murder mystery aboard an overnight train.',
      ),
      makeBook(
        'm2',
        'The Locked Study Mystery',
        'Arthur Hayes',
        ['mystery', 'detective', 'poison'],
        'An inspector investigates an impossible murder inside a snowy manor house.',
      ),
      makeBook(
        't1',
        'Distributed Consensus Systems',
        'Lin Chen',
        ['raft', 'kubernetes', 'distributed'],
        'Formal proofs for fault-tolerant replication and leader election protocols.',
      ),
    ]

    const textMap = new Map<string, string>([
      ['m1', 'inspector suspects interrogation clues railway carriage'],
      ['m2', 'inspector suspects interrogation clues library portrait'],
      ['t1', 'quorum heartbeat log replication snapshot cluster'],
    ])

    const matches = findSimilarBooks('m1', books, textMap, 4)
    expect(matches.length).toBeGreaterThanOrEqual(1)
    expect(matches[0].book.id).toBe('m2')
    expect(matches[0].score).toBeGreaterThan(0.15)
    expect(matches[0].sharedTerms).toContain('mystery')
    expect(matches[0].sharedTerms).toContain('detective')
    // Unrelated systems book should not beat the mystery book
    if (matches[1]) {
      expect(matches[0].score).toBeGreaterThan(matches[1].score)
    }
  })

  it('handles 0 or 1 book edge cases gracefully', () => {
    expect(findSimilarBooks('missing', [], new Map())).toEqual([])
    const solo = [makeBook('solo', 'Solo Title', 'A', ['math'], 'Algebra')]
    expect(findSimilarBooks('solo', solo, new Map())).toEqual([])
  })
})
