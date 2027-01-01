import {
  Bookmark,
  Download,
  Highlighter,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { sanitizeText } from '../security/sanitizer'
import type {
  AnnotationRecord,
  AnnotationType,
  BookRecord,
} from '../types/book'
import {
  buildMarkdownFilename,
  downloadMarkdownFile,
  exportAnnotationsToMarkdown,
  formatAnnotationLocation,
  HIGHLIGHT_COLOR_HEX,
} from './markdownExport'

type FilterTab = 'all' | 'highlight' | 'bookmark' | 'note'

interface AnnotationsDrawerProps {
  book: BookRecord
  annotations: AnnotationRecord[]
  focusedAnnotationId?: string | null
  onJump: (annotation: AnnotationRecord) => void
  onUpdateNote: (id: string, note: string) => Promise<void>
  onDelete: (annotation: AnnotationRecord) => Promise<void>
  onClose: () => void
}

function getTypeIcon(type: AnnotationType) {
  if (type === 'bookmark') return Bookmark
  if (type === 'note') return StickyNote
  return Highlighter
}

export function AnnotationsDrawer({
  book,
  annotations,
  focusedAnnotationId,
  onJump,
  onUpdateNote,
  onDelete,
  onClose,
}: AnnotationsDrawerProps) {
  const [tab, setTab] = useState<FilterTab>('all')
  const [editingId, setEditingId] = useState<string | null>(
    focusedAnnotationId ?? null,
  )
  const [noteDraft, setNoteDraft] = useState<string>(() => {
    if (!focusedAnnotationId) return ''
    return annotations.find((a) => a.id === focusedAnnotationId)?.note ?? ''
  })

  const filtered = useMemo(() => {
    if (tab === 'all') return annotations
    if (tab === 'note') {
      return annotations.filter(
        (a) => a.type === 'note' || Boolean(a.note?.trim()),
      )
    }
    return annotations.filter((a) => a.type === tab)
  }, [annotations, tab])

  const handleExport = () => {
    const md = exportAnnotationsToMarkdown(book, annotations)
    downloadMarkdownFile(buildMarkdownFilename(book.title), md)
  }

  const startEditing = (item: AnnotationRecord) => {
    setEditingId(item.id)
    setNoteDraft(item.note ?? '')
  }

  const saveEdit = async (id: string) => {
    await onUpdateNote(id, sanitizeText(noteDraft))
    setEditingId(null)
    setNoteDraft('')
  }

  return (
    <div className="absolute inset-0 z-30 flex justify-end">
      <button
        type="button"
        aria-label="Close annotations drawer"
        onClick={onClose}
        className="flex-1 cursor-default bg-black/45"
      />
      <aside
        role="dialog"
        aria-label="Highlights, notes, and bookmarks"
        className="flex h-full w-96 max-w-[92vw] flex-col border-l border-forest-border bg-forest-bg/95 shadow-2xl backdrop-blur"
      >
        <div className="flex items-center justify-between border-b border-forest-border px-4 py-3">
          <h2 className="text-sm font-semibold text-forest-text">
            Annotations{' '}
            <span className="ml-1 tabular-nums text-xs text-forest-dim">
              ({annotations.length})
            </span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close annotations"
            className="rounded-md p-1 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 border-b border-forest-border px-4 py-3">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-forest-accent px-3 py-2 text-xs font-semibold text-forest-on-accent transition-colors hover:bg-forest-accent-hover"
          >
            <Download className="h-3.5 w-3.5" />
            Export Markdown (.md)
          </button>

          <div className="grid grid-cols-4 gap-1 rounded-lg border border-forest-border bg-forest-surface p-1 text-[11px]">
            {(
              [
                ['all', 'All'],
                ['highlight', 'Highlights'],
                ['bookmark', 'Bookmarks'],
                ['note', 'Notes'],
              ] as Array<[FilterTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`rounded-md py-1 font-medium transition-colors ${
                  tab === id
                    ? 'bg-forest-accent/20 text-forest-text'
                    : 'text-forest-muted hover:text-forest-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
          {filtered.length === 0 ? (
            <p className="px-3 py-10 text-center text-xs text-forest-dim">
              No {tab === 'all' ? 'annotations' : `${tab}s`} yet.
            </p>
          ) : (
            filtered.map((item) => {
              const Icon = getTypeIcon(item.type)
              const dotColor = item.color
                ? HIGHLIGHT_COLOR_HEX[item.color]
                : '#94a3b8'
              const isEditing = editingId === item.id
              const isFocused = focusedAnnotationId === item.id

              return (
                <article
                  key={item.id}
                  className={`rounded-xl border p-3 text-xs transition-colors ${
                    isFocused
                      ? 'border-forest-accent/50 bg-forest-surface/20'
                      : 'border-forest-border bg-forest-surface/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onJump(item)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-medium text-forest-accent-hover hover:text-forest-text"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: dotColor }}
                      />
                      <Icon className="h-3 w-3 shrink-0 opacity-80" />
                      <span className="truncate">
                        {formatAnnotationLocation(item)}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete annotation"
                      onClick={() => void onDelete(item)}
                      className="rounded p-1 text-forest-dim transition-colors hover:bg-status-danger-bg hover:text-status-danger"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>

                  {item.quote && (
                    <button
                      type="button"
                      onClick={() => onJump(item)}
                      className="mt-2 block w-full border-l-2 pl-2.5 text-left leading-relaxed text-forest-text"
                      style={{ borderColor: dotColor }}
                    >
                      <span className="line-clamp-4">{item.quote}</span>
                    </button>
                  )}

                  {isEditing ? (
                    <div className="mt-2.5 space-y-1.5">
                      <textarea
                        rows={2}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="Write a note…"
                        autoFocus
                        className="w-full resize-y rounded-lg border border-forest-accent/50 bg-forest-bg px-2.5 py-1.5 text-xs text-forest-text outline-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded px-2 py-1 text-forest-muted hover:bg-forest-elevated"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEdit(item.id)}
                          className="rounded bg-forest-accent px-2.5 py-1 font-medium text-forest-on-accent hover:bg-forest-accent-hover"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2">
                      {item.note && (
                        <p className="rounded-lg bg-forest-bg/70 px-2.5 py-1.5 text-[11px] leading-relaxed text-forest-muted">
                          {item.note}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => startEditing(item)}
                        className="mt-1 text-[11px] text-forest-muted hover:text-forest-accent-hover"
                      >
                        {item.note ? 'Edit note' : '+ Add note'}
                      </button>
                    </div>
                  )}
                </article>
              )
            })
          )}
        </div>
      </aside>
    </div>
  )
}
