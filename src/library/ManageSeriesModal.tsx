import {
  ArrowDown,
  ArrowUp,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { sanitizeText } from '../security/sanitizer'
import type { BookMetadataPatch, BookRecord } from '../types/book'
import { normalizeAuthorName, splitTitleSubtitle } from './metadataNormalize'

interface ManageSeriesModalProps {
  books: BookRecord[]
  initialSeriesName?: string
  initialBookId?: string
  onSaveBatch: (
    updates: Array<{ bookId: string; patch: BookMetadataPatch }>,
  ) => Promise<void>
  onClose: () => void
}

interface SeriesDraftItem {
  book: BookRecord
  index: number
}

export function ManageSeriesModal({
  books,
  initialSeriesName = '',
  initialBookId,
  onSaveBatch,
  onClose,
}: ManageSeriesModalProps) {
  const existingSeriesNames = useMemo(() => {
    const map = new Map<string, string>()
    for (const book of books) {
      const cleaned = book.seriesName?.replace(/\s+/g, ' ').trim()
      if (cleaned) {
        const key = cleaned.toLowerCase()
        if (!map.has(key)) map.set(key, cleaned)
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b))
  }, [books])

  const [seriesName, setSeriesName] = useState(initialSeriesName)
  const [items, setItems] = useState<SeriesDraftItem[]>(() => {
    const normalizedInit = initialSeriesName.trim().toLowerCase()
    const matching = normalizedInit
      ? books
          .filter(
            (b) =>
              (b.seriesName?.replace(/\s+/g, ' ').trim().toLowerCase() ?? '') ===
              normalizedInit,
          )
          .sort((a, b) => {
            const ia = a.seriesIndex ?? Number.POSITIVE_INFINITY
            const ib = b.seriesIndex ?? Number.POSITIVE_INFINITY
            if (ia !== ib) return ia - ib
            return a.title.localeCompare(b.title)
          })
      : []

    if (initialBookId && !matching.some((b) => b.id === initialBookId)) {
      const extra = books.find((b) => b.id === initialBookId)
      if (extra) matching.push(extra)
    }

    return matching.map((book, idx) => ({
      book,
      index:
        typeof book.seriesIndex === 'number' && Number.isFinite(book.seriesIndex)
          ? book.seriesIndex
          : idx + 1,
    }))
  })
  const [removedIds, setRemovedIds] = useState<string[]>([])
  const [selectedAddBookId, setSelectedAddBookId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [onClose])

  const itemIds = useMemo(() => new Set(items.map((item) => item.book.id)), [items])
  const availableBooks = useMemo(
    () =>
      books
        .filter((b) => !itemIds.has(b.id))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [books, itemIds],
  )

  const handleMove = (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction
    if (targetIdx < 0 || targetIdx >= items.length) return
    setItems((prev) => {
      const copy = [...prev]
      const temp = copy[idx]
      copy[idx] = copy[targetIdx]
      copy[targetIdx] = temp
      return copy.map((entry, pos) => ({ ...entry, index: pos + 1 }))
    })
  }

  const handleAddBook = () => {
    if (!selectedAddBookId) return
    const target = books.find((b) => b.id === selectedAddBookId)
    if (!target) return
    setRemovedIds((prev) => prev.filter((id) => id !== target.id))
    setItems((prev) => [...prev, { book: target, index: prev.length + 1 }])
    setSelectedAddBookId('')
  }

  const handleRemoveBook = (bookId: string) => {
    setItems((prev) => prev.filter((entry) => entry.book.id !== bookId))
    setRemovedIds((prev) => (prev.includes(bookId) ? prev : [...prev, bookId]))
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    const cleanName = sanitizeText(seriesName).replace(/\s+/g, ' ').trim()
    if (items.length > 0 && !cleanName) {
      setError('Enter a series name for the assigned books.')
      return
    }

    setSaving(true)
    try {
      const updates: Array<{ bookId: string; patch: BookMetadataPatch }> = []
      for (const entry of items) {
        const safeIndex =
          Number.isFinite(entry.index) && entry.index >= 0
            ? entry.index
            : undefined
        updates.push({
          bookId: entry.book.id,
          patch: {
            seriesName: cleanName || undefined,
            seriesIndex: safeIndex,
          },
        })
      }
      for (const bookId of removedIds) {
        updates.push({
          bookId,
          patch: {
            seriesName: undefined,
            seriesIndex: undefined,
          },
        })
      }
      if (updates.length > 0) {
        await onSaveBatch(updates)
      }
      onClose()
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to save series changes.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-bg/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Manage Series and Order"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-forest-border/80 bg-forest-surface shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-forest-border bg-forest-bg/80 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Layers className="h-5 w-5 text-forest-accent" />
            <div>
              <h2 className="text-sm font-semibold text-forest-text">
                Manage Series &amp; Order
              </h2>
              <p className="text-[11px] text-forest-muted">
                Assign books and reorder them in one place
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manage series dialog"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-forest-muted hover:bg-forest-elevated hover:text-forest-text -mr-2"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <label className="block space-y-1">
            <span className="font-medium text-forest-muted">Series Name</span>
            <input
              type="text"
              list="sanctum-existing-series"
              value={seriesName}
              onChange={(e) => setSeriesName(e.target.value)}
              placeholder="e.g. The Housemaid"
              className="min-h-[44px] w-full rounded-lg border border-forest-border bg-forest-bg px-3 text-sm text-forest-text outline-none focus:border-forest-accent"
            />
            <datalist id="sanctum-existing-series">
              {existingSeriesNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-medium text-forest-muted">
                Books in Series ({items.length})
              </span>
              {items.length > 1 && (
                <span className="text-[11px] text-forest-dim">
                  Use arrows or type # order
                </span>
              )}
            </div>

            {items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-forest-border bg-forest-bg/50 px-4 py-6 text-center text-forest-muted">
                No books in this series yet. Add books below.
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((entry, idx) => {
                  const { title: mainTitle } = splitTitleSubtitle(entry.book.title)
                  return (
                    <li
                      key={entry.book.id}
                      className="flex items-center gap-2 rounded-xl border border-forest-border bg-forest-bg/70 p-2"
                    >
                      <input
                        type="number"
                        step="any"
                        min={0}
                        aria-label={`Order number for ${mainTitle}`}
                        value={Number.isFinite(entry.index) ? entry.index : ''}
                        onChange={(e) => {
                          const parsed = Number.parseFloat(e.target.value)
                          setItems((prev) =>
                            prev.map((row) =>
                              row.book.id === entry.book.id
                                ? {
                                    ...row,
                                    index: Number.isFinite(parsed)
                                      ? parsed
                                      : Number.NaN,
                                  }
                                : row,
                            ),
                          )
                        }}
                        className="min-h-[44px] w-14 shrink-0 rounded-lg border border-forest-border bg-forest-surface px-2 text-center text-xs tabular-nums text-forest-text outline-none focus:border-forest-accent"
                      />

                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-forest-text">
                          {mainTitle}
                        </p>
                        <p className="truncate text-[11px] text-forest-muted">
                          {normalizeAuthorName(entry.book.author)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMove(idx, -1)}
                          aria-label={`Move ${mainTitle} up`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-forest-muted hover:bg-forest-elevated hover:text-forest-text disabled:opacity-30"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === items.length - 1}
                          onClick={() => handleMove(idx, 1)}
                          aria-label={`Move ${mainTitle} down`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-forest-muted hover:bg-forest-elevated hover:text-forest-text disabled:opacity-30"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveBook(entry.book.id)}
                          aria-label={`Remove ${mainTitle} from series`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-forest-dim hover:bg-status-danger-bg hover:text-status-danger"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {availableBooks.length > 0 && (
            <div className="flex items-center gap-2 pt-1">
              <select
                aria-label="Add book to series"
                value={selectedAddBookId}
                onChange={(e) => setSelectedAddBookId(e.target.value)}
                className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-forest-border bg-forest-bg px-3 text-xs text-forest-text outline-none focus:border-forest-accent"
              >
                <option value="">Add another book to this series…</option>
                {availableBooks.map((book) => (
                  <option key={book.id} value={book.id}>
                    {splitTitleSubtitle(book.title).title}
                    {book.seriesName ? ` (${book.seriesName})` : ''}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedAddBookId}
                onClick={handleAddBook}
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg border border-forest-border bg-forest-bg px-3 text-xs font-medium text-forest-accent-hover hover:border-forest-accent/50 hover:bg-forest-elevated disabled:opacity-40"
              >
                <Plus className="h-4 w-4" />
                Add
              </button>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-status-danger"
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-forest-border bg-forest-bg/70 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-lg border border-forest-border px-4 text-xs font-medium text-forest-muted hover:bg-forest-elevated hover:text-forest-text"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-lg bg-forest-accent px-4 text-xs font-semibold text-forest-on-accent hover:bg-forest-accent-hover disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save Series'}
          </button>
        </div>
      </form>
    </div>
  )
}
