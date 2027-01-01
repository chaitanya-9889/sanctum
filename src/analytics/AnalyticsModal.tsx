import {
  BarChart3,
  BookCheck,
  Clock,
  Flame,
  Gauge,
  Loader2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { listReadingSessions } from '../storage/db'
import type { ReadingSessionRecord } from '../types/analytics'
import type { BookRecord } from '../types/book'
import {
  computeReadingStats,
  formatDurationCompact,
} from './readingAnalytics'

export interface AnalyticsModalProps {
  books: BookRecord[]
  onOpenBook?: (book: BookRecord) => void
  onClose: () => void
}

function getHeatmapCellClass(durationMs: number): string {
  if (durationMs <= 0) return 'bg-forest-elevated/70 border-forest-border'
  const minutes = durationMs / 60_000
  if (minutes < 10) return 'bg-forest-accent/20 border-forest-accent/30'
  if (minutes < 25) return 'bg-forest-accent/45 border-forest-accent/55'
  if (minutes < 45) return 'bg-forest-accent/70 border-forest-accent/80'
  return 'bg-forest-accent border-forest-accent-hover'
}

export function AnalyticsModal({
  books,
  onOpenBook,
  onClose,
}: AnalyticsModalProps) {
  const [sessions, setSessions] = useState<ReadingSessionRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [onClose])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const items = await listReadingSessions()
        if (cancelled) return
        setSessions(items)
      } catch (err: unknown) {
        if (cancelled) return
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to load reading analytics.',
        )
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const stats = useMemo(
    () => computeReadingStats(sessions, books),
    [books, sessions],
  )

  const last14Days = stats.dailyActivity.slice(-14)
  const maxBarMs = Math.max(
    60_000,
    ...last14Days.map((day) => day.durationMs),
  )

  const weeks: Array<typeof stats.dailyActivity> = []
  for (let i = 0; i < stats.dailyActivity.length; i += 7) {
    weeks.push(stats.dailyActivity.slice(i, i + 7))
  }

  const maxTopBookMs = Math.max(
    1,
    ...stats.topBooks.map((item) => item.durationMs),
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-bg/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="analytics-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-forest-border bg-forest-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-forest-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-forest-accent/30 bg-forest-accent/15 text-forest-accent-hover">
              <BarChart3 className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="analytics-modal-title"
                className="text-sm font-semibold text-forest-text"
              >
                Reading Insights
              </h2>
              <p className="text-xs text-forest-muted">
                100% local analytics computed from your reading sessions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reading insights"
            className="rounded-lg p-1.5 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-14 text-sm text-forest-muted">
              <Loader2 className="h-5 w-5 animate-spin text-forest-accent" />
              <span>Computing local insights…</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-status-danger-border bg-status-danger-bg p-4 text-xs text-status-danger">
              {error}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-forest-border bg-forest-bg/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-forest-muted">
                    <Gauge className="h-3.5 w-3.5 text-forest-accent" />
                    Avg Reading Speed
                  </div>
                  <p className="mt-1.5 text-xl font-semibold tabular-nums text-forest-text">
                    {stats.averageWpm} <span className="text-xs font-normal text-forest-muted">WPM</span>
                  </p>
                  <p className="mt-0.5 text-[10px] text-forest-dim">
                    {stats.isWpmPersonalized
                      ? 'Rolling session avg'
                      : 'Default baseline'}
                  </p>
                </div>

                <div className="rounded-xl border border-forest-border bg-forest-bg/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-forest-muted">
                    <Flame className="h-3.5 w-3.5 text-status-warn" />
                    Streak
                  </div>
                  <p className="mt-1.5 text-xl font-semibold tabular-nums text-forest-text">
                    {stats.currentStreakDays}{' '}
                    <span className="text-xs font-normal text-forest-muted">
                      {stats.currentStreakDays === 1 ? 'day' : 'days'}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[10px] text-forest-dim">
                    Best: {stats.longestStreakDays}{' '}
                    {stats.longestStreakDays === 1 ? 'day' : 'days'}
                  </p>
                </div>

                <div className="rounded-xl border border-forest-border bg-forest-bg/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-forest-muted">
                    <Clock className="h-3.5 w-3.5 text-status-ok" />
                    Total Time Read
                  </div>
                  <p className="mt-1.5 text-xl font-semibold tabular-nums text-forest-text">
                    {formatDurationCompact(stats.totalDurationMs)}
                  </p>
                  <p className="mt-0.5 text-[10px] text-forest-dim">
                    {stats.totalSessions}{' '}
                    {stats.totalSessions === 1 ? 'session' : 'sessions'}
                  </p>
                </div>

                <div className="rounded-xl border border-forest-border bg-forest-bg/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-forest-muted">
                    <BookCheck className="h-3.5 w-3.5 text-forest-accent" />
                    Books Finished
                  </div>
                  <p className="mt-1.5 text-xl font-semibold tabular-nums text-forest-text">
                    {stats.booksFinishedCount}
                  </p>
                  <p className="mt-0.5 text-[10px] text-forest-dim">
                    of {books.length} in library
                  </p>
                </div>
              </div>

              <section className="rounded-xl border border-forest-border bg-forest-bg/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-forest-muted">
                    12-Week Activity Heatmap
                  </h3>
                  <div className="flex items-center gap-1 text-[10px] text-forest-dim">
                    <span>Less</span>
                    {[0, 5, 15, 35, 60].map((mins) => (
                      <span
                        key={mins}
                        className={`h-2.5 w-2.5 rounded-[2px] border ${getHeatmapCellClass(mins * 60_000)}`}
                      />
                    ))}
                    <span>More</span>
                  </div>
                </div>

                <div className="overflow-x-auto pb-1">
                  <div className="inline-flex gap-1.5">
                    {weeks.map((week, wIdx) => (
                      <div key={wIdx} className="flex flex-col gap-1.5">
                        {week.map((day) => {
                          const mins = Math.round(day.durationMs / 60_000)
                          const label =
                            day.durationMs <= 0
                              ? `${day.dayKey}: No reading`
                              : `${day.dayKey}: ${mins < 1 ? '<1' : mins} min (${day.sessions} session${day.sessions === 1 ? '' : 's'})`
                          return (
                            <div
                              key={day.dayKey}
                              title={label}
                              aria-label={label}
                              className={`h-3.5 w-3.5 rounded-[3px] border transition-transform hover:scale-125 ${getHeatmapCellClass(day.durationMs)}`}
                            />
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </section>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <section className="rounded-xl border border-forest-border bg-forest-bg/60 p-4">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-forest-muted">
                    Last 14 Days
                  </h3>
                  <div className="flex h-32 items-end gap-1.5">
                    {last14Days.map((day) => {
                      const pct =
                        day.durationMs > 0
                          ? Math.max(8, Math.round((day.durationMs / maxBarMs) * 100))
                          : 2
                      const mins = Math.round(day.durationMs / 60_000)
                      return (
                        <div
                          key={day.dayKey}
                          className="flex h-full flex-1 flex-col items-center justify-end gap-1"
                          title={`${day.dayKey}: ${mins}m`}
                        >
                          <div
                            className={`w-full rounded-t transition-all ${
                              day.durationMs > 0
                                ? 'bg-forest-accent/85 hover:bg-forest-accent-hover'
                                : 'bg-forest-elevated/70'
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                          <span className="text-[9px] tabular-nums text-forest-dim">
                            {day.dayKey.slice(-2)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </section>

                <section className="rounded-xl border border-forest-border bg-forest-bg/60 p-4">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-forest-muted">
                    Most Read Books
                  </h3>
                  {stats.topBooks.length === 0 ? (
                    <p className="py-8 text-center text-xs text-forest-dim">
                      Read for at least 10 seconds to record your first session.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {stats.topBooks.map((item) => {
                        const target = books.find((b) => b.id === item.bookId)
                        const widthPct = Math.max(
                          6,
                          Math.round((item.durationMs / maxTopBookMs) * 100),
                        )
                        return (
                          <li key={item.bookId} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              {target && onOpenBook ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose()
                                    onOpenBook(target)
                                  }}
                                  className="truncate text-left font-medium text-forest-text hover:text-forest-accent-hover"
                                >
                                  {item.title}
                                </button>
                              ) : (
                                <span className="truncate font-medium text-forest-muted">
                                  {item.title}
                                </span>
                              )}
                              <span className="shrink-0 tabular-nums text-forest-muted">
                                {formatDurationCompact(item.durationMs)}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-forest-elevated">
                              <div
                                className="h-full rounded-full bg-forest-accent/80"
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
