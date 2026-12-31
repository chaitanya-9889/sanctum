import { describe, expect, it } from 'vitest'
import {
  computeVocabDeckStats,
  createNewVocabularyCard,
  DAY_MS,
  getDueVocabularyCards,
  MIN_EASE_FACTOR,
  previewNextIntervals,
  reviewVocabularyCard,
} from './sm2'

describe('SM-2 spaced repetition scheduler', () => {
  const baseTime = 1_700_000_000_000

  function freshCard(word = 'stochastic') {
    return createNewVocabularyCard(
      {
        id: `card-${word}`,
        word,
        normalizedWord: word,
        definition: 'Randomly determined.',
      },
      baseTime,
    )
  }

  it('schedules Good progression 1d -> 6d -> round(prev * easeFactor)', () => {
    const r1 = reviewVocabularyCard(freshCard(), 2, baseTime)
    expect(r1.repetitions).toBe(1)
    expect(r1.intervalDays).toBe(1)
    expect(r1.nextReviewAt).toBe(baseTime + DAY_MS)

    const r2 = reviewVocabularyCard(r1, 2, baseTime)
    expect(r2.repetitions).toBe(2)
    expect(r2.intervalDays).toBe(6)
    expect(r2.nextReviewAt).toBe(baseTime + 6 * DAY_MS)

    const r3 = reviewVocabularyCard(r2, 2, baseTime)
    expect(r3.repetitions).toBe(3)
    expect(r3.intervalDays).toBe(15)
  })

  it('handles Hard and Easy intervals and adjusts easeFactor properly', () => {
    const card = freshCard('bayesian')
    const easy = reviewVocabularyCard(card, 3, baseTime)
    expect(easy.intervalDays).toBe(4)
    expect(easy.easeFactor).toBe(2.65)

    const hard = reviewVocabularyCard(easy, 1, baseTime)
    expect(hard.intervalDays).toBe(5)
    expect(hard.easeFactor).toBe(2.5)
  })

  it('resets repetitions, increments lapses, and enforces 1.3 easeFactor floor on Again', () => {
    let card = {
      ...freshCard('entropy'),
      repetitions: 4,
      intervalDays: 30,
      easeFactor: 1.4,
      lapses: 1,
    }
    card = reviewVocabularyCard(card, 0, baseTime)
    expect(card.repetitions).toBe(0)
    expect(card.intervalDays).toBe(1)
    expect(card.lapses).toBe(2)
    expect(card.easeFactor).toBe(MIN_EASE_FACTOR)

    // Repeated lapses never drop below 1.3.
    const again = reviewVocabularyCard(card, 0, baseTime)
    expect(again.easeFactor).toBe(MIN_EASE_FACTOR)
    expect(again.lapses).toBe(3)
  })

  it('filters due cards, computes deck stats, and formats interval previews', () => {
    const dueCard = freshCard('due')
    const masteredCard = {
      ...freshCard('mastered'),
      repetitions: 3,
      intervalDays: 15,
      nextReviewAt: baseTime + 15 * DAY_MS,
    }

    const due = getDueVocabularyCards([masteredCard, dueCard], baseTime)
    expect(due.map((c) => c.id)).toEqual(['card-due'])

    expect(computeVocabDeckStats([masteredCard, dueCard], baseTime)).toEqual({
      total: 2,
      dueNow: 1,
      learning: 1,
      mastered: 1,
    })

    const previews = previewNextIntervals(masteredCard)
    expect(previews[0]).toBe('1d')
    expect(previews[2]).toBe('1.3mo')
    expect(previews[3]).toBe('1.6mo')
  })
})
