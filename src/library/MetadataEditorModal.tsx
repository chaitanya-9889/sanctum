import { ImagePlus, Plus, RotateCcw, Sparkles, Trash2, X } from 'lucide-react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import { findSimilarBooks } from '../analytics/tfidfRecommender'
import { sanitizeText } from '../security/sanitizer'
import { estimateReadingMinutes } from '../storage/bookImporter'
import { listAllSearchIndexes } from '../storage/db'
import type {
  BookMetadataPatch,
  BookRecord,
  BookStatus,
  ShelfRecord,
} from '../types/book'
import { STATUS_LABELS } from './libraryFilters'

const MAX_COVER_WIDTH = 480
const ACCEPTED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
])

interface MetadataEditorModalProps {
  book: BookRecord
  allBooks?: BookRecord[]
  shelves: ShelfRecord[]
  onCreateShelf: (name: string) => Promise<ShelfRecord>
  onSave: (bookId: string, patch: BookMetadataPatch) => Promise<void>
  onOpenBook?: (book: BookRecord) => void
  onClose: () => void
}

async function compressCoverImage(file: File): Promise<string> {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Please choose a PNG, JPEG, or WebP image.')
  }

  const bitmapUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not decode cover image.'))
      el.src = bitmapUrl
    })

    const naturalW = img.naturalWidth || 1
    const naturalH = img.naturalHeight || 1
    const scale = naturalW > MAX_COVER_WIDTH ? MAX_COVER_WIDTH / naturalW : 1
    const width = Math.max(1, Math.round(naturalW * scale))
    const height = Math.max(1, Math.round(naturalH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Canvas context unavailable for cover compression.')
    }
    ctx.drawImage(img, 0, 0, width, height)

    const webp = canvas.toDataURL('image/webp', 0.82)
    if (webp.startsWith('data:image/webp')) {
      return webp
    }
    return canvas.toDataURL('image/jpeg', 0.84)
  } finally {
    URL.revokeObjectURL(bitmapUrl)
  }
}

export function MetadataEditorModal({
  book,
  allBooks = [],
  shelves,
  onCreateShelf,
  onSave,
  onOpenBook,
  onClose,
}: MetadataEditorModalProps) {
  const coverInputRef = useRef<HTMLInputElement | null>(null)
  const [title, setTitle] = useState(book.title)
  const [author, setAuthor] = useState(book.author)
  const [status, setStatus] = useState<BookStatus>(book.status)
  const [seriesName, setSeriesName] = useState(book.seriesName ?? '')
  const [seriesIndex, setSeriesIndex] = useState(
    book.seriesIndex !== undefined ? String(book.seriesIndex) : '',
  )
  const [selectedShelves, setSelectedShelves] = useState<string[]>(
    book.shelves ?? [],
  )
  const [newShelfName, setNewShelfName] = useState('')
  const [tags, setTags] = useState<string[]>(book.tags ?? [])
  const [tagDraft, setTagDraft] = useState('')
  const [description, setDescription] = useState(book.description ?? '')
  const [estimatedMinutes, setEstimatedMinutes] = useState(() => {
    const minutes = estimateReadingMinutes(book)
    return minutes !== undefined ? String(minutes) : ''
  })
  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(
    book.coverDataUrl,
  )
  const [coverError, setCoverError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [textByBookId, setTextByBookId] = useState<Map<string, string>>(
    () => new Map(),
  )

  useEffect(() => {
    if (allBooks.length < 2) return
    let cancelled = false
    const loadIndexText = async () => {
      try {
        const entries = await listAllSearchIndexes()
        if (cancelled) return
        const nextMap = new Map<string, string>()
        for (const entry of entries) {
          const text = entry.chunks
            .slice(0, 6)
            .map((chunk) => chunk.text)
            .join(' ')
            .slice(0, 12_000)
          if (text) nextMap.set(entry.bookId, text)
        }
        setTextByBookId(nextMap)
      } catch {
        // Metadata-only similarity still works if searchIndex cannot be read.
      }
    }
    void loadIndexText()
    return () => {
      cancelled = true
    }
  }, [allBooks.length])

  const shelfNameMap = useMemo(
    () => new Map(shelves.map((shelf) => [shelf.id, shelf.name])),
    [shelves],
  )
  const similarBooks = useMemo(
    () => findSimilarBooks(book.id, allBooks, textByBookId, 4, shelfNameMap),
    [allBooks, book.id, shelfNameMap, textByBookId],
  )

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [onClose])

  const handleToggleShelf = (shelfId: string) => {
    setSelectedShelves((prev) =>
      prev.includes(shelfId)
        ? prev.filter((id) => id !== shelfId)
        : [...prev, shelfId],
    )
  }

  const handleAddShelf = async () => {
    const cleaned = sanitizeText(newShelfName)
    if (!cleaned) return
    const created = await onCreateShelf(cleaned)
    setSelectedShelves((prev) =>
      prev.includes(created.id) ? prev : [...prev, created.id],
    )
    setNewShelfName('')
  }

  const commitTagsFromInput = (raw: string) => {
    const parts = raw
      .split(',')
      .map((item) => sanitizeText(item))
      .filter(Boolean)
    if (parts.length === 0) return
    setTags((prev) => {
      const existing = new Set(prev.map((t) => t.toLowerCase()))
      const next = [...prev]
      for (const part of parts) {
        if (!existing.has(part.toLowerCase())) {
          existing.add(part.toLowerCase())
          next.push(part)
        }
      }
      return next
    })
  }

  const handleAddTag = () => {
    commitTagsFromInput(tagDraft)
    setTagDraft('')
  }

  const handleCoverUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setCoverError(null)
    try {
      const compressed = await compressCoverImage(file)
      setCoverDataUrl(compressed)
    } catch (err: unknown) {
      setCoverError(
        err instanceof Error ? err.message : 'Unable to process cover image.',
      )
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return

    const finalTitle = sanitizeText(title) || book.title
    const finalAuthor = sanitizeText(author) || 'Unknown Author'
    const finalSeries = sanitizeText(seriesName)
    const parsedIndex = Number.parseFloat(seriesIndex)
    const parsedMinutes = Number.parseInt(estimatedMinutes, 10)

    const mergedTags = [...tags]
    if (tagDraft.trim()) {
      const existing = new Set(mergedTags.map((t) => t.toLowerCase()))
      for (const raw of tagDraft.split(',')) {
        const cleaned = sanitizeText(raw)
        if (cleaned && !existing.has(cleaned.toLowerCase())) {
          existing.add(cleaned.toLowerCase())
          mergedTags.push(cleaned)
        }
      }
    }

    const patch: BookMetadataPatch = {
      title: finalTitle,
      author: finalAuthor,
      status,
      seriesName: finalSeries || undefined,
      seriesIndex:
        finalSeries && Number.isFinite(parsedIndex) && parsedIndex >= 0
          ? parsedIndex
          : undefined,
      shelves: selectedShelves,
      tags: mergedTags,
      description: sanitizeText(description) || undefined,
      estimatedMinutes:
        Number.isFinite(parsedMinutes) && parsedMinutes > 0
          ? Math.min(3000, Math.max(5, parsedMinutes))
          : undefined,
      coverDataUrl,
    }

    setSaving(true)
    try {
      await onSave(book.id, patch)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-bg/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Edit metadata for ${book.title}`}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-forest-border/80 bg-forest-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-forest-border px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-forest-text">
              Edit Book Details
            </h2>
            <p className="truncate text-xs text-forest-muted">{book.fileName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close editor"
            className="rounded-lg p-1.5 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 sm:grid-cols-[160px_1fr]">
            <div className="space-y-3">
              <div className="aspect-[2/3] w-full overflow-hidden rounded-xl border border-forest-border/80 bg-forest-bg">
                {coverDataUrl ? (
                  <img
                    src={coverDataUrl}
                    alt={`${title} cover preview`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center p-3 text-center text-xs text-forest-dim">
                    Default cover placeholder
                  </div>
                )}
              </div>

              <input
                ref={coverInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleCoverUpload(e)}
                className="hidden"
                aria-label="Upload custom cover image"
              />

              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-forest-border bg-forest-elevated px-3 py-1.5 text-xs font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-border"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-forest-accent" />
                  Upload Cover
                </button>
                {coverDataUrl && (
                  <button
                    type="button"
                    onClick={() => setCoverDataUrl(null)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-forest-border px-3 py-1.5 text-xs text-forest-muted transition-colors hover:bg-forest-elevated hover:text-status-danger"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Cover
                  </button>
                )}
              </div>
              {coverError && (
                <p className="text-[11px] text-status-danger">{coverError}</p>
              )}
              <p className="text-[11px] leading-snug text-forest-dim">
                Resized client-side to max 480px width (WebP/JPEG) to keep local
                storage compact.
              </p>
            </div>

            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-xs font-medium text-forest-muted">
                    Title
                  </span>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm text-forest-text outline-none focus:border-forest-accent"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-forest-muted">
                    Author
                  </span>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    className="w-full rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm text-forest-text outline-none focus:border-forest-accent"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-forest-muted">
                    Status
                  </span>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as BookStatus)}
                    className="w-full rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm text-forest-text outline-none focus:border-forest-accent"
                  >
                    {(
                      Object.entries(STATUS_LABELS) as Array<
                        [BookStatus, string]
                      >
                    ).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-forest-muted">
                    Series Name
                  </span>
                  <input
                    type="text"
                    placeholder="e.g., Hands-On ML"
                    value={seriesName}
                    onChange={(e) => setSeriesName(e.target.value)}
                    className="w-full rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-forest-muted">
                      Series #
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      placeholder="1"
                      value={seriesIndex}
                      onChange={(e) => setSeriesIndex(e.target.value)}
                      className="w-full rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm tabular-nums text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-forest-muted">
                      Est. Minutes
                    </span>
                    <input
                      type="number"
                      min={5}
                      max={3000}
                      value={estimatedMinutes}
                      onChange={(e) => setEstimatedMinutes(e.target.value)}
                      className="w-full rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm tabular-nums text-forest-text outline-none focus:border-forest-accent"
                    />
                  </label>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-forest-muted">
                  Shelves
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {shelves.map((shelf) => {
                    const active = selectedShelves.includes(shelf.id)
                    return (
                      <button
                        key={shelf.id}
                        type="button"
                        onClick={() => handleToggleShelf(shelf.id)}
                        className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                          active
                            ? 'border-forest-accent/50 bg-forest-accent/15 text-forest-text'
                            : 'border-forest-border bg-forest-bg text-forest-muted hover:border-forest-border hover:text-forest-text'
                        }`}
                      >
                        {shelf.name}
                      </button>
                    )
                  })}
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      placeholder="New shelf…"
                      value={newShelfName}
                      onChange={(e) => setNewShelfName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          void handleAddShelf()
                        }
                      }}
                      className="w-28 rounded-md border border-forest-border bg-forest-bg px-2 py-1 text-xs text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddShelf()}
                      aria-label="Create shelf"
                      className="rounded-md border border-forest-border bg-forest-elevated p-1 text-forest-muted transition-colors hover:border-forest-accent/50 hover:text-forest-accent-hover"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-forest-muted">
                  Tags
                </span>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 rounded-md border border-forest-border bg-forest-elevated px-2 py-0.5 text-xs text-forest-text"
                    >
                      {tag}
                      <button
                        type="button"
                        aria-label={`Remove tag ${tag}`}
                        onClick={() =>
                          setTags((prev) => prev.filter((item) => item !== tag))
                        }
                        className="text-forest-muted hover:text-status-danger"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Add tags (comma-separated, e.g. cryptography, python)"
                    value={tagDraft}
                    onChange={(e) => setTagDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleAddTag()
                      }
                    }}
                    className="flex-1 rounded-lg border border-forest-border bg-forest-bg px-3 py-1.5 text-xs text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent"
                  />
                  <button
                    type="button"
                    onClick={handleAddTag}
                    className="rounded-lg border border-forest-border bg-forest-elevated px-3 py-1.5 text-xs font-medium text-forest-text transition-colors hover:bg-forest-border"
                  >
                    Add
                  </button>
                </div>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-forest-muted">
                  Description / Notes
                </span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short summary or study context…"
                  className="w-full resize-y rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent"
                />
              </label>

              {similarBooks.length > 0 && (
                <section className="rounded-xl border border-forest-border bg-forest-bg/60 p-3">
                  <h3 className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-forest-text">
                    <Sparkles className="h-3.5 w-3.5 text-forest-accent" />
                    Similar in Your Library
                  </h3>
                  <ul className="space-y-2">
                    {similarBooks.map((match) => (
                      <li
                        key={match.book.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-forest-border/80 bg-forest-surface/70 px-2.5 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium text-forest-text">
                              {match.book.title}
                            </span>
                            <span className="shrink-0 rounded bg-forest-accent/15 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-forest-accent-hover">
                              {Math.round(match.score * 100)}% match
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-forest-muted">
                            {match.book.author}
                          </p>
                          {match.sharedTerms.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {match.sharedTerms.map((term) => (
                                <span
                                  key={term}
                                  className="rounded bg-forest-elevated px-1.5 py-0.5 text-[10px] text-forest-muted"
                                >
                                  {term}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        {onOpenBook && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose()
                              onOpenBook(match.book)
                            }}
                            className="shrink-0 rounded-md border border-forest-accent/40 bg-forest-accent/10 px-2 py-1 text-[11px] font-medium text-forest-text transition-colors hover:bg-forest-accent/20"
                          >
                            Open Book
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-forest-border bg-forest-bg/60 px-5 py-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-forest-border bg-forest-surface px-4 py-2 text-sm font-medium text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-forest-accent px-4 py-2 text-sm font-medium text-forest-on-accent transition-colors hover:bg-forest-accent-hover disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
