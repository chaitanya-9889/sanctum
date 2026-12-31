import type {
  BookEtaEstimate,
  DailyActivityPoint,
  ReadingSessionRecord,
  ReadingStatsSummary,
  TopBookReadEntry,
} from '../types/analytics'
import type { BookRecord } from '../types/book'

export const DEFAULT_READING_WPM = 220
export const MIN_VALID_WPM = 80
export const MAX_VALID_WPM = 900
export const MIN_STREAK_DAY_MS = 60_000
export const HEATMAP_DAYS = 84

const MS_PER_DAY = 86_400_000

/**
 * Formats a timestamp as YYYY-MM-DD in the user's local timezone.
 */
export function toLocalDayKey(timestampMs: number): string {
  const d = new Date(timestampMs)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function dayKeyToLocalNoon(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map((part) => Number.parseInt(part, 10))
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0).getTime()
}

function shiftLocalDayKey(dayKey: string, deltaDays: number): string {
  return toLocalDayKey(dayKeyToLocalNoon(dayKey) + deltaDays * MS_PER_DAY)
}

export function clampSessionWpm(wpm: number): number | undefined {
  if (!Number.isFinite(wpm) || wpm < MIN_VALID_WPM || wpm > MAX_VALID_WPM) {
    return undefined
  }
  return Math.round(wpm)
}

/**
 * Pure heuristic estimating total word count for a book from its estimatedMinutes
 * or file size. Returns undefined for CBZ comic archives.
 */
export function estimateBookWordCount(
  book: Pick<BookRecord, 'format' | 'fileSize' | 'estimatedMinutes'>,
): number | undefined {
  if (book.format === 'cbz') return undefined
  if (
    typeof book.estimatedMinutes === 'number' &&
    Number.isFinite(book.estimatedMinutes) &&
    book.estimatedMinutes > 0
  ) {
    return Math.round(book.estimatedMinutes * DEFAULT_READING_WPM)
  }
  const kb = Math.max(1, book.fileSize / 1024)
  let estMinutes = 60
  switch (book.format) {
    case 'pdf':
      estMinutes = kb / 28
      break
    case 'epub':
      estMinutes = kb / 10
      break
    case 'mobi':
    case 'azw3':
      estMinutes = kb / 12
      break
    case 'fb2':
      estMinutes = kb / 8
      break
  }
  const clampedMinutes = Math.min(3000, Math.max(5, estMinutes))
  return Math.round(clampedMinutes * DEFAULT_READING_WPM)
}

export function computeReadingStats(
  sessions: ReadingSessionRecord[],
  books: BookRecord[],
  nowMs: number = Date.now(),
): ReadingStatsSummary {
  let totalDurationMs = 0
  let weightedWpmSum = 0
  let weightedWpmDuration = 0

  const durationByDay = new Map<string, { durationMs: number; sessions: number }>()
  const durationByBook = new Map<string, number>()

  for (const session of sessions) {
    const duration = Math.max(0, Number.isFinite(session.durationMs) ? session.durationMs : 0)
    if (duration <= 0) continue

    totalDurationMs += duration

    const dayKey =
      /^\d{4}-\d{2}-\d{2}$/.test(session.dayKey)
        ? session.dayKey
        : toLocalDayKey(session.endedAt || session.startedAt)
    const dayBucket = durationByDay.get(dayKey) ?? { durationMs: 0, sessions: 0 }
    dayBucket.durationMs += duration
    dayBucket.sessions += 1
    durationByDay.set(dayKey, dayBucket)

    durationByBook.set(
      session.bookId,
      (durationByBook.get(session.bookId) ?? 0) + duration,
    )

    if (typeof session.wpm === 'number') {
      const validWpm = clampSessionWpm(session.wpm)
      if (validWpm !== undefined) {
        weightedWpmSum += validWpm * duration
        weightedWpmDuration += duration
      }
    }
  }

  const isWpmPersonalized = weightedWpmDuration > 0
  const averageWpm = isWpmPersonalized
    ? Math.round(weightedWpmSum / weightedWpmDuration)
    : DEFAULT_READING_WPM

  // Active streak days: days with >= 60_000 ms reading time
  const activeDayKeys = new Set<string>()
  for (const [dayKey, info] of durationByDay.entries()) {
    if (info.durationMs >= MIN_STREAK_DAY_MS) {
      activeDayKeys.add(dayKey)
    }
  }

  const todayKey = toLocalDayKey(nowMs)
  const yesterdayKey = shiftLocalDayKey(todayKey, -1)

  let currentStreakDays = 0
  let cursorKey = activeDayKeys.has(todayKey)
    ? todayKey
    : activeDayKeys.has(yesterdayKey)
      ? yesterdayKey
      : null
  while (cursorKey && activeDayKeys.has(cursorKey)) {
    currentStreakDays += 1
    cursorKey = shiftLocalDayKey(cursorKey, -1)
  }

  const sortedActiveDays = Array.from(activeDayKeys).sort()
  let longestStreakDays = 0
  let run = 0
  for (let i = 0; i < sortedActiveDays.length; i += 1) {
    if (
      i > 0 &&
      shiftLocalDayKey(sortedActiveDays[i - 1], 1) === sortedActiveDays[i]
    ) {
      run += 1
    } else {
      run = 1
    }
    if (run > longestStreakDays) longestStreakDays = run
  }

  // Build 84-day (12-week) heatmap series ending today
  const dailyActivity: DailyActivityPoint[] = []
  for (let offset = HEATMAP_DAYS - 1; offset >= 0; offset -= 1) {
    const key = shiftLocalDayKey(todayKey, -offset)
    const bucket = durationByDay.get(key)
    dailyActivity.push({
      dayKey: key,
      durationMs: bucket?.durationMs ?? 0,
      sessions: bucket?.sessions ?? 0,
    })
  }

  const bookMap = new Map(books.map((book) => [book.id, book]))
  const topBooks: TopBookReadEntry[] = Array.from(durationByBook.entries())
    .map(([bookId, durationMs]) => {
      const book = bookMap.get(bookId)
      return {
        bookId,
        title: book?.title ?? 'Removed Book',
        author: book?.author ?? 'Unknown Author',
        durationMs,
      }
    })
    .filter((entry) => entry.durationMs > 0)
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, 5)

  const booksFinishedCount = books.filter(
    (book) => book.status === 'finished',
  ).length

  return {
    totalDurationMs,
    totalSessions: sessions.length,
    averageWpm,
    isWpmPersonalized,
    currentStreakDays,
    longestStreakDays,
    booksFinishedCount,
    dailyActivity,
    topBooks,
  }
}

export function estimateBookEta(
  book: Pick<BookRecord, 'format' | 'fileSize' | 'estimatedMinutes'>,
  currentFraction: number,
  averageWpm: number,
  isPersonalized: boolean,
  chapterRemainingWords?: number,
): BookEtaEstimate | undefined {
  const totalWords = estimateBookWordCount(book)
  if (totalWords === undefined) return undefined

  const effectiveWpm =
    clampSessionWpm(averageWpm) ?? DEFAULT_READING_WPM
  const clampedFraction = Math.min(1, Math.max(0, Number.isFinite(currentFraction) ? currentFraction : 0))
  const remainingWords = Math.max(0, totalWords * (1 - clampedFraction))
  const bookRemainingMinutes = Math.max(0, remainingWords / effectiveWpm)

  const chapterRemainingMinutes =
    typeof chapterRemainingWords === 'number' &&
    Number.isFinite(chapterRemainingWords) &&
    chapterRemainingWords >= 0
      ? Math.max(0, chapterRemainingWords / effectiveWpm)
      : undefined

  return {
    bookRemainingMinutes,
    chapterRemainingMinutes,
    effectiveWpm,
    isPersonalized,
  }
}

export function formatEtaCompact(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return 'Done'
  if (minutes < 1) return '< 1m'
  const rounded = Math.round(minutes)
  if (rounded < 60) return `${rounded}m`
  const hours = Math.floor(rounded / 60)
  const mins = rounded % 60
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`
}

export function formatDurationCompact(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0m'
  const totalMinutes = Math.round(ms / 60_000)
  if (totalMinutes < 1) return '< 1m'
  if (totalMinutes < 60) return `${totalMinutes}m`
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`
}
