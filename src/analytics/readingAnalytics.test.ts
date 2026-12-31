import { describe, expect, it } from 'vitest'
import type { ReadingSessionRecord } from '../types/analytics'
import type { BookRecord } from '../types/book'
import {
  clampSessionWpm,
  computeReadingStats,
  DEFAULT_READING_WPM,
  estimateBookEta,
  formatEtaCompact,
  toLocalDayKey,
} from './readingAnalytics'

function makeBook(overrides: Partial<BookRecord> = {}): BookRecord {
  return {
    id: overrides.id ?? 'b1',
    sha256: overrides.sha256 ?? 'h1',
    title: overrides.title ?? 'Applied Cryptography',
    author: overrides.author ?? 'Bruce Schneier',
    format: overrides.format ?? 'epub',
    fileSize: overrides.fileSize ?? 500_000,
    fileName: overrides.fileName ?? 'crypto.epub',
    mimeType: overrides.mimeType ?? 'application/epub+zip',
    coverDataUrl: null,
    status: overrides.status ?? 'reading',
    addedAt: 1000,
    lastOpenedAt: 2000,
    estimatedMinutes: overrides.estimatedMinutes ?? 100,
  }
}

function makeSession(
  dayOffsetFromNow: number,
  nowMs: number,
  durationMs: number,
  wpm?: number,
  bookId = 'b1',
): ReadingSessionRecord {
  const endedAt = nowMs - dayOffsetFromNow * 86_400_000
  return {
    id: `s-${dayOffsetFromNow}-${durationMs}-${wpm ?? 'n'}`,
    bookId,
    startedAt: endedAt - durationMs,
    endedAt,
    durationMs,
    progressDelta: 0.05,
    wordsEstimate: 1000,
    wpm,
    dayKey: toLocalDayKey(endedAt),
  }
}

describe('readingAnalytics', () => {
  it('clamps extreme WPM outliers and computes duration-weighted rolling average', () => {
    expect(clampSessionWpm(50)).toBeUndefined()
    expect(clampSessionWpm(1200)).toBeUndefined()
    expect(clampSessionWpm(245.6)).toBe(246)

    const now = new Date(2026, 11, 31, 12, 0, 0).getTime()
    const books = [makeBook()]
    const sessions = [
      makeSession(0, now, 600_000, 200), // 10 min @ 200 WPM
      makeSession(0, now, 1_200_000, 260), // 20 min @ 260 WPM
      makeSession(0, now, 300_000, 40), // ignored outlier (< 80)
      makeSession(0, now, 300_000, 1500), // ignored outlier (> 900)
    ]

    const stats = computeReadingStats(sessions, books, now)
    // Weighted avg = (10*200 + 20*260) / 30 = 240 WPM
    expect(stats.averageWpm).toBe(240)
    expect(stats.isWpmPersonalized).toBe(true)
    expect(stats.totalDurationMs).toBe(2_400_000)

    const fallback = computeReadingStats([], books, now)
    expect(fallback.averageWpm).toBe(DEFAULT_READING_WPM)
    expect(fallback.isWpmPersonalized).toBe(false)
  })

  it('computes active streaks ending today or yesterday, ignores <60s days, and finds longest streak', () => {
    const now = new Date(2026, 11, 31, 10, 0, 0).getTime()
    const books = [makeBook({ status: 'finished' }), makeBook({ id: 'b2', status: 'reading' })]

    // Active streak ending yesterday (days -1, -2, -3) = 3 days
    // Earlier longer streak at days -10, -11, -12, -13, -14 = 5 days
    // Multi-session day at -1 should count once; 30s day at -5 should not count
    const sessions = [
      makeSession(1, now, 45_000, 220),
      makeSession(1, now, 45_000, 220), // total 90s -> active!
      makeSession(2, now, 120_000, 220),
      makeSession(3, now, 120_000, 220),
      makeSession(5, now, 30_000, 220), // < 60s -> not active
      makeSession(10, now, 120_000, 220),
      makeSession(11, now, 120_000, 220),
      makeSession(12, now, 120_000, 220),
      makeSession(13, now, 120_000, 220),
      makeSession(14, now, 120_000, 220),
    ]

    const stats = computeReadingStats(sessions, books, now)
    expect(stats.currentStreakDays).toBe(3)
    expect(stats.longestStreakDays).toBe(5)
    expect(stats.booksFinishedCount).toBe(1)
    expect(stats.dailyActivity).toHaveLength(84)

    // Broken streak (last active 2 days ago)
    const broken = computeReadingStats([makeSession(2, now, 120_000, 220)], books, now)
    expect(broken.currentStreakDays).toBe(0)
    expect(broken.longestStreakDays).toBe(1)
  })

  it('estimates book and chapter ETA and returns undefined for CBZ comic archives', () => {
    const epub = makeBook({ estimatedMinutes: 100 }) // 22,000 estimated words
    const eta = estimateBookEta(epub, 0.5, 220, true, 1100)
    expect(eta).toBeDefined()
    expect(eta?.bookRemainingMinutes).toBeCloseTo(50, 1)
    expect(eta?.chapterRemainingMinutes).toBeCloseTo(5, 1)
    expect(eta?.isPersonalized).toBe(true)

    expect(formatEtaCompact(0.4)).toBe('< 1m')
    expect(formatEtaCompact(14.2)).toBe('14m')
    expect(formatEtaCompact(135)).toBe('2h 15m')

    const cbz = makeBook({ format: 'cbz', estimatedMinutes: undefined })
    expect(estimateBookEta(cbz, 0.25, 220, false)).toBeUndefined()
  })
})
