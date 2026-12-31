export interface ReadingSessionRecord {
  id: string
  bookId: string
  startedAt: number
  endedAt: number
  durationMs: number
  progressDelta: number
  wordsEstimate: number
  wpm?: number
  dayKey: string
}

export interface DailyActivityPoint {
  dayKey: string
  durationMs: number
  sessions: number
}

export interface TopBookReadEntry {
  bookId: string
  title: string
  author: string
  durationMs: number
}

export interface ReadingStatsSummary {
  totalDurationMs: number
  totalSessions: number
  averageWpm: number
  isWpmPersonalized: boolean
  currentStreakDays: number
  longestStreakDays: number
  booksFinishedCount: number
  dailyActivity: DailyActivityPoint[]
  topBooks: TopBookReadEntry[]
}

export interface BookEtaEstimate {
  bookRemainingMinutes: number
  chapterRemainingMinutes?: number
  effectiveWpm: number
  isPersonalized: boolean
}
