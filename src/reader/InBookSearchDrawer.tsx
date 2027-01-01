import { Loader2, Search, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'

export interface InBookSearchResult {
  id: string
  label: string
  pre: string
  match: string
  post: string
  cfi?: string
  page?: number
}

interface InBookSearchDrawerProps {
  searching: boolean
  progress: number
  results: InBookSearchResult[]
  hasSearched: boolean
  initialQuery?: string
  onSearch: (query: string) => void
  onCancel: () => void
  onSelect: (result: InBookSearchResult) => void
  onClose: () => void
}

export function InBookSearchDrawer({
  searching,
  progress,
  results,
  hasSearched,
  initialQuery = '',
  onSearch,
  onCancel,
  onSelect,
  onClose,
}: InBookSearchDrawerProps) {
  const [query, setQuery] = useState(initialQuery)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = query.trim()
    if (!trimmed) return
    onSearch(trimmed)
  }

  return (
    <div className="absolute inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] top-[calc(60px+env(safe-area-inset-top))] z-30 flex justify-end">
      <button
        type="button"
        aria-label="Close in-book search"
        onClick={onClose}
        className="flex-1 cursor-default bg-black/45"
      />
      <aside
        role="dialog"
        aria-label="Search inside book"
        className="flex h-full w-88 max-w-[92vw] flex-col border-l border-forest-border bg-forest-bg/95 shadow-2xl backdrop-blur"
      >
        <div className="flex items-center justify-between border-b border-forest-border px-4 py-3">
          <h2 className="text-sm font-semibold text-forest-text">
            Search in Book
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search panel"
            className="rounded-md p-1 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-2 border-b border-forest-border px-4 py-3"
        >
          <div className="flex gap-1.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-forest-dim" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search phrase…"
                autoFocus
                className="w-full rounded-lg border border-forest-border bg-forest-surface py-1.5 pl-8 pr-2.5 text-xs text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent"
              />
            </div>
            {searching ? (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-forest-border bg-forest-elevated px-3 py-1.5 text-xs font-medium text-forest-text hover:bg-forest-border"
              >
                Stop
              </button>
            ) : (
              <button
                type="submit"
                className="rounded-lg bg-forest-accent px-3 py-1.5 text-xs font-semibold text-forest-on-accent hover:bg-forest-accent-hover"
              >
                Find
              </button>
            )}
          </div>

          {searching && (
            <div className="space-y-1">
              <div className="h-1 w-full overflow-hidden rounded-full bg-forest-elevated">
                <div
                  className="h-full rounded-full bg-forest-accent-hover transition-[width] duration-150"
                  style={{
                    width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-forest-muted">
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin text-forest-accent" />
                  Searching…
                </span>
                <span className="tabular-nums">
                  {Math.round(progress * 100)}% · {results.length} found
                </span>
              </div>
            </div>
          )}

          {!searching && hasSearched && (
            <p className="text-[11px] tabular-nums text-forest-muted">
              {results.length} match{results.length === 1 ? '' : 'es'} found
            </p>
          )}
        </form>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
          {!hasSearched && !searching && (
            <p className="px-3 py-10 text-center text-xs text-forest-dim">
              Enter a keyword or phrase to search this book offline.
            </p>
          )}

          {hasSearched && !searching && results.length === 0 && (
            <p className="px-3 py-10 text-center text-xs text-forest-dim">
              No matches found.
            </p>
          )}

          {results.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item)}
              className="w-full rounded-lg border border-forest-border/90 bg-forest-surface/60 p-2.5 text-left text-xs transition-colors hover:border-forest-accent/40 hover:bg-forest-surface"
            >
              <div className="mb-1 truncate text-[10px] font-semibold uppercase tracking-wide text-forest-accent">
                {item.label}
              </div>
              <p className="leading-relaxed text-forest-muted">
                <span>{item.pre}</span>
                <mark className="rounded bg-status-warn-bg px-0.5 text-status-warn">
                  {item.match}
                </mark>
                <span>{item.post}</span>
              </p>
            </button>
          ))}
        </div>
      </aside>
    </div>
  )
}
