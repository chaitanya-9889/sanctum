import { AlertTriangle, ArrowLeft, Loader2 } from 'lucide-react'
import {
  Component,
  useCallback,
  useEffect,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react'
import { getProgress, updateBookLastOpened } from '../storage/db'
import { binaryStorage } from '../storage/opfs'
import type { BookRecord, ReadingProgress } from '../types/book'
import { EpubReader } from './EpubReader'
import { PdfReader } from './PdfReader'

interface ErrorBoundaryProps {
  children: ReactNode
  onBack: () => void
}

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

class ReaderErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Unexpected reader error.',
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Reader error boundary caught error:', error, info)
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full flex-col items-center justify-center bg-[#0b1120] p-6 text-center">
          <div className="max-w-md rounded-xl border border-red-500/30 bg-slate-900 p-6">
            <AlertTriangle className="mx-auto h-8 w-8 text-red-400" />
            <h2 className="mt-3 text-base font-semibold text-slate-100">
              Reader encountered an error
            </h2>
            <p className="mt-2 text-sm text-slate-400">{this.state.message}</p>
            <button
              type="button"
              onClick={this.props.onBack}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-sky-400"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Library
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

interface ReaderShellProps {
  book: BookRecord
  onBack: () => void
}

export function ReaderShell({ book, onBack }: ReaderShellProps) {
  const [blob, setBlob] = useState<Blob | null>(null)
  const [initialProgress, setInitialProgress] = useState<
    ReadingProgress | undefined
  >(undefined)
  const [progressFraction, setProgressFraction] = useState(0)
  const [progressLabel, setProgressLabel] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    const loadBook = async () => {
      setLoading(true)
      setError(null)
      try {
        const [storedBlob, progress] = await Promise.all([
          binaryStorage.read(book.id),
          getProgress(book.id),
        ])
        if (cancelled) return

        if (!storedBlob) {
          setError(
            'Book binary could not be found in local storage. Try re-importing the file.',
          )
          setLoading(false)
          return
        }

        void updateBookLastOpened(book.id).catch(() => undefined)
        setBlob(storedBlob)
        setInitialProgress(progress)
        setProgressFraction(progress?.fraction ?? 0)
        setProgressLabel(
          progress?.page && progress?.totalPages
            ? `Page ${progress.page} / ${progress.totalPages}`
            : '',
        )
        setLoading(false)
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load book from local storage.',
          )
          setLoading(false)
        }
      }
    }

    void loadBook()
    return () => {
      cancelled = true
    }
  }, [book.id])

  const handleProgressChange = useCallback(
    (fraction: number, label: string) => {
      setProgressFraction(fraction)
      setProgressLabel(label)
    },
    [],
  )

  const percent = Math.round(
    Math.min(1, Math.max(0, progressFraction)) * 100,
  )

  return (
    <div className="flex h-full w-full flex-col bg-[#0b1120] text-slate-100">
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-slate-950 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-600 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Library</span>
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-slate-100">
              {book.title}
            </h1>
            <p className="truncate text-xs text-slate-400">{book.author}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <span className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-300">
            {book.format}
          </span>
          <div
            className="flex items-center gap-2 text-xs tabular-nums text-slate-300"
            title={progressLabel || `${percent}% complete`}
          >
            <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-slate-800 sm:block">
              <div
                className="h-full rounded-full bg-sky-400 transition-[width] duration-200"
                style={{ width: `${percent}%` }}
              />
            </div>
            <span className="min-w-[2.5rem] text-right">{percent}%</span>
          </div>
        </div>
      </header>

      <main className="relative flex-1 overflow-hidden">
        <ReaderErrorBoundary onBack={onBack}>
          {loading ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-300">
              <Loader2 className="h-6 w-6 animate-spin text-sky-400" />
              <p className="text-sm">Preparing reader…</p>
            </div>
          ) : error || !blob ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6">
                <AlertTriangle className="mx-auto h-8 w-8 text-amber-400" />
                <h2 className="mt-3 text-base font-semibold text-slate-100">
                  Unable to open book
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  {error ?? 'Missing book data.'}
                </p>
                <button
                  type="button"
                  onClick={onBack}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 transition-colors hover:bg-sky-400"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to Library
                </button>
              </div>
            </div>
          ) : book.format === 'pdf' ? (
            <PdfReader
              book={book}
              blob={blob}
              initialProgress={initialProgress}
              onProgressChange={handleProgressChange}
            />
          ) : (
            <EpubReader
              book={book}
              blob={blob}
              initialProgress={initialProgress}
              onProgressChange={handleProgressChange}
            />
          )}
        </ReaderErrorBoundary>
      </main>
    </div>
  )
}
