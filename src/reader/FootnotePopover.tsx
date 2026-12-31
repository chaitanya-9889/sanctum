import { ArrowUpRight, X } from 'lucide-react'
import { useEffect, useMemo, type MouseEvent } from 'react'
import { sanitizeHtml } from '../security/sanitizer'

export interface FootnotePopoverData {
  label: string
  html: string
  href: string
  kind: 'footnote' | 'endnote' | 'note' | 'reference'
}

interface FootnotePopoverProps {
  footnote: FootnotePopoverData
  onJump: (href: string) => void
  onClose: () => void
}

const KIND_LABELS: Record<FootnotePopoverData['kind'], string> = {
  footnote: 'Footnote',
  endnote: 'Endnote',
  note: 'Note',
  reference: 'Reference',
}

export function FootnotePopover({
  footnote,
  onJump,
  onClose,
}: FootnotePopoverProps) {
  const safeHtml = useMemo(() => sanitizeHtml(footnote.html), [footnote.html])

  const handleContentClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const anchor = target.closest('a[href]')
    if (!anchor) return
    const href = anchor.getAttribute('href')?.trim() ?? ''
    if (href.startsWith('#')) {
      event.preventDefault()
    }
  }

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={KIND_LABELS[footnote.kind]}
    >
      <button
        type="button"
        aria-label="Close footnote"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/45 backdrop-blur-[1px]"
      />

      <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="rounded border border-sky-500/30 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300">
              {KIND_LABELS[footnote.kind]}
            </span>
            {footnote.label && (
              <span className="truncate text-xs text-slate-400">
                {footnote.label}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close footnote popover"
            className="rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          className="max-h-[50vh] overflow-y-auto px-4 py-3 text-sm leading-relaxed text-slate-200 [&_a]:text-sky-400 [&_a]:underline [&_code]:rounded [&_code]:bg-slate-950 [&_code]:px-1 [&_p+p]:mt-2"
          onClick={handleContentClick}
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />

        <div className="flex items-center justify-between border-t border-slate-800 bg-slate-950/60 px-4 py-2.5 text-xs">
          <button
            type="button"
            onClick={() => onJump(footnote.href)}
            className="inline-flex items-center gap-1 font-medium text-sky-400 transition-colors hover:text-sky-300"
          >
            Jump to note
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-700 bg-slate-900 px-3 py-1 text-slate-300 transition-colors hover:bg-slate-800 hover:text-slate-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
