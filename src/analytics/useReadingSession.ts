import { useCallback, useEffect, useRef } from 'react'
import { saveReadingSession } from '../storage/db'
import type { ReadingSessionRecord } from '../types/analytics'
import type { BookRecord } from '../types/book'
import {
  clampSessionWpm,
  estimateBookWordCount,
  toLocalDayKey,
} from './readingAnalytics'

const IDLE_TIMEOUT_MS = 90_000
const MIN_SESSION_MS = 10_000
const TICK_MS = 1_000

/**
 * Tracks active reading milliseconds while the tab is visible and the reader
 * has interacted within the last 90 seconds. Flushes valid sessions (>= 10s) to
 * sanctum-db readingSessions on unmount, visibilitychange (hidden), and pagehide.
 */
export function useReadingSession(
  book: Pick<BookRecord, 'id' | 'format' | 'fileSize' | 'estimatedMinutes'>,
  active: boolean,
  currentFraction: number,
  onSessionSaved?: () => void,
): { recordActivity: () => void } {
  const activeMsRef = useRef(0)
  const startedAtRef = useRef<number | null>(null)
  const lastTickRef = useRef<number>(0)
  const lastInteractionRef = useRef<number>(0)
  const startFractionRef = useRef<number>(currentFraction)
  const latestFractionRef = useRef<number>(currentFraction)
  const hasBaselineFractionRef = useRef(false)
  const bookRef = useRef(book)
  const onSavedRef = useRef(onSessionSaved)

  useEffect(() => {
    bookRef.current = book
  }, [book])

  useEffect(() => {
    onSavedRef.current = onSessionSaved
  }, [onSessionSaved])

  useEffect(() => {
    latestFractionRef.current = currentFraction
    if (active && !hasBaselineFractionRef.current) {
      startFractionRef.current = currentFraction
      hasBaselineFractionRef.current = true
    }
  }, [active, currentFraction])

  const recordActivity = useCallback(() => {
    const now = Date.now()
    lastInteractionRef.current = now
    if (active && startedAtRef.current === null) {
      startedAtRef.current = now
      lastTickRef.current = now
    }
  }, [active])

  const flushSession = useCallback(() => {
    const durationMs = Math.round(activeMsRef.current)
    const startedAt = startedAtRef.current
    const startFraction = startFractionRef.current
    const endFraction = latestFractionRef.current

    activeMsRef.current = 0
    startedAtRef.current = null
    lastTickRef.current = Date.now()
    startFractionRef.current = endFraction

    if (!startedAt || durationMs < MIN_SESSION_MS) {
      return
    }

    const endedAt = Date.now()
    const currentBook = bookRef.current
    const progressDelta = Math.max(0, Math.min(1, endFraction - startFraction))
    const totalWords = estimateBookWordCount(currentBook)
    const wordsEstimate =
      totalWords !== undefined ? Math.round(totalWords * progressDelta) : 0
    const durationMinutes = durationMs / 60_000
    const rawWpm =
      wordsEstimate > 0 && durationMinutes > 0
        ? wordsEstimate / durationMinutes
        : 0
    const wpm = rawWpm > 0 ? clampSessionWpm(rawWpm) : undefined

    const record: ReadingSessionRecord = {
      id: crypto.randomUUID(),
      bookId: currentBook.id,
      startedAt,
      endedAt,
      durationMs,
      progressDelta,
      wordsEstimate,
      wpm,
      dayKey: toLocalDayKey(endedAt),
    }

    void saveReadingSession(record)
      .then(() => {
        onSavedRef.current?.()
      })
      .catch((err: unknown) => {
        console.warn('Failed to persist reading session:', err)
      })
  }, [])

  useEffect(() => {
    if (!active) return

    const now = Date.now()
    startedAtRef.current = now
    lastTickRef.current = now
    lastInteractionRef.current = now
    startFractionRef.current = latestFractionRef.current
    hasBaselineFractionRef.current = true

    const timer = window.setInterval(() => {
      const tickNow = Date.now()
      const elapsed = Math.max(0, Math.min(5_000, tickNow - lastTickRef.current))
      lastTickRef.current = tickNow

      const isVisible = document.visibilityState === 'visible'
      const isRecentlyActive = tickNow - lastInteractionRef.current <= IDLE_TIMEOUT_MS
      if (isVisible && isRecentlyActive) {
        if (startedAtRef.current === null) {
          startedAtRef.current = tickNow
          startFractionRef.current = latestFractionRef.current
        }
        activeMsRef.current += elapsed
      }
    }, TICK_MS)

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushSession()
      } else {
        const resumeNow = Date.now()
        lastTickRef.current = resumeNow
        lastInteractionRef.current = resumeNow
      }
    }

    const onPageHide = () => {
      flushSession()
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      flushSession()
    }
  }, [active, book.id, flushSession])

  return { recordActivity }
}
