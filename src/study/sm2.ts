import type { Sm2Rating, VocabularyCardRecord } from '../types/study'

export const DAY_MS = 86_400_000
export const DEFAULT_EASE_FACTOR = 2.5
export const MIN_EASE_FACTOR = 1.3

export interface VocabDeckStats {
  total: number
  dueNow: number
  learning: number
  mastered: number
}

function roundEase(value: number): number {
  return Math.round(Math.max(MIN_EASE_FACTOR, value) * 100) / 100
}

export function createNewVocabularyCard(
  input: {
    id?: string
    word: string
    normalizedWord: string
    definition: string
    partOfSpeech?: string
    contextSentence?: string
    bookId?: string
    bookTitle?: string
    cfi?: string
  },
  nowMs = Date.now(),
): VocabularyCardRecord {
  return {
    id: input.id ?? crypto.randomUUID(),
    word: input.word,
    normalizedWord: input.normalizedWord,
    definition: input.definition,
    partOfSpeech: input.partOfSpeech,
    contextSentence: input.contextSentence,
    bookId: input.bookId,
    bookTitle: input.bookTitle,
    cfi: input.cfi,
    createdAt: nowMs,
    updatedAt: nowMs,
    repetitions: 0,
    intervalDays: 0,
    easeFactor: DEFAULT_EASE_FACTOR,
    lapses: 0,
    nextReviewAt: nowMs,
  }
}

/**
 * Pure SuperMemo-2 scheduler updating repetitions, intervalDays, easeFactor,
 * lapses, and nextReviewAt according to user recall rating (0..3).
 */
export function reviewVocabularyCard(
  card: VocabularyCardRecord,
  rating: Sm2Rating,
  nowMs = Date.now(),
): VocabularyCardRecord {
  const prevReps = Math.max(0, Math.floor(card.repetitions))
  const prevInterval = Math.max(0, Math.round(card.intervalDays))
  const prevEase = Number.isFinite(card.easeFactor)
    ? Math.max(MIN_EASE_FACTOR, card.easeFactor)
    : DEFAULT_EASE_FACTOR

  let repetitions: number
  let intervalDays: number
  let easeFactor: number
  let lapses = Math.max(0, Math.floor(card.lapses))

  switch (rating) {
    case 0: // Again
      repetitions = 0
      intervalDays = 1
      lapses += 1
      easeFactor = roundEase(prevEase - 0.2)
      break
    case 1: // Hard
      repetitions = prevReps + 1
      intervalDays =
        prevReps === 0 ? 1 : Math.max(1, Math.round(prevInterval * 1.2))
      easeFactor = roundEase(prevEase - 0.15)
      break
    case 2: // Good
      repetitions = prevReps + 1
      if (prevReps === 0) {
        intervalDays = 1
      } else if (prevReps === 1) {
        intervalDays = 6
      } else {
        intervalDays = Math.max(
          prevInterval + 1,
          Math.round(prevInterval * prevEase),
        )
      }
      easeFactor = roundEase(prevEase)
      break
    case 3: // Easy
      repetitions = prevReps + 1
      if (prevReps === 0) {
        intervalDays = 4
      } else if (prevReps === 1) {
        intervalDays = 10
      } else {
        intervalDays = Math.max(
          prevInterval + 2,
          Math.round(prevInterval * prevEase * 1.3),
        )
      }
      easeFactor = roundEase(prevEase + 0.15)
      break
  }

  return {
    ...card,
    repetitions,
    intervalDays,
    easeFactor,
    lapses,
    nextReviewAt: nowMs + intervalDays * DAY_MS,
    lastReviewedAt: nowMs,
    updatedAt: nowMs,
  }
}

export function formatIntervalDays(days: number): string {
  const safe = Math.max(1, Math.round(days))
  if (safe < 30) return `${safe}d`
  if (safe < 365) {
    const months = Math.round((safe / 30) * 10) / 10
    return Number.isInteger(months) ? `${months}mo` : `${months.toFixed(1)}mo`
  }
  const years = Math.round((safe / 365) * 10) / 10
  return Number.isInteger(years) ? `${years}y` : `${years.toFixed(1)}y`
}

export function previewNextIntervals(
  card: VocabularyCardRecord,
): Record<Sm2Rating, string> {
  const baseNow = 0
  return {
    0: formatIntervalDays(reviewVocabularyCard(card, 0, baseNow).intervalDays),
    1: formatIntervalDays(reviewVocabularyCard(card, 1, baseNow).intervalDays),
    2: formatIntervalDays(reviewVocabularyCard(card, 2, baseNow).intervalDays),
    3: formatIntervalDays(reviewVocabularyCard(card, 3, baseNow).intervalDays),
  }
}

export function getDueVocabularyCards(
  cards: readonly VocabularyCardRecord[],
  nowMs = Date.now(),
): VocabularyCardRecord[] {
  return cards
    .filter((card) => card.nextReviewAt <= nowMs)
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt || a.createdAt - b.createdAt)
}

export function isCardMastered(card: VocabularyCardRecord): boolean {
  return card.repetitions >= 2 && card.intervalDays >= 6
}

export function computeVocabDeckStats(
  cards: readonly VocabularyCardRecord[],
  nowMs = Date.now(),
): VocabDeckStats {
  let dueNow = 0
  let mastered = 0
  for (const card of cards) {
    if (card.nextReviewAt <= nowMs) dueNow += 1
    if (isCardMastered(card)) mastered += 1
  }
  return {
    total: cards.length,
    dueNow,
    learning: cards.length - mastered,
    mastered,
  }
}
