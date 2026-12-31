import {
  AlertTriangle,
  Download,
  FileOutput,
  FolderKey,
  Loader2,
  Printer,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import {
  FolderFileMissingError,
  FolderPermissionError,
  readMountedBookFile,
} from '../storage/folderMount'
import { binaryStorage } from '../storage/opfs'
import type { BookRecord } from '../types/book'
import {
  buildPrintableHtmlFromEpub,
  DEFAULT_PDF_EXPORT_OPTIONS,
  downloadPrintableHtml,
  triggerSandboxedPrint,
  type EpubPrintDocumentResult,
  type PdfExportOptions,
  type PdfFontFamily,
  type PdfMarginPreset,
  type PdfPageSize,
} from './epubToPdf'

export interface EpubToPdfModalProps {
  book: BookRecord
  preloadedBlob?: Blob | null
  onClose: () => void
}

export function EpubToPdfModal({
  book,
  preloadedBlob = null,
  onClose,
}: EpubToPdfModalProps) {
  const [options, setOptions] = useState<PdfExportOptions>(
    DEFAULT_PDF_EXPORT_OPTIONS,
  )
  const [sourceBlob, setSourceBlob] = useState<Blob | null>(preloadedBlob)
  const [loadingBlob, setLoadingBlob] = useState(!preloadedBlob)
  const [permissionFolder, setPermissionFolder] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [prepared, setPrepared] = useState<EpubPrintDocumentResult | null>(null)
  const [preparing, setPreparing] = useState(Boolean(preloadedBlob))
  const [printing, setPrinting] = useState(false)

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [onClose])

  useEffect(() => {
    if (preloadedBlob) return
    let cancelled = false

    const loadBlob = async () => {
      try {
        const loaded =
          book.storageType === 'folder'
            ? await readMountedBookFile(book)
            : await binaryStorage.read(book.id)
        if (cancelled) return
        if (!loaded) {
          setError(
            'Source EPUB could not be found in local storage. Try re-importing it.',
          )
        } else {
          setSourceBlob(loaded)
          setPreparing(true)
        }
      } catch (err: unknown) {
        if (cancelled) return
        if (err instanceof FolderPermissionError) {
          setPermissionFolder(err.folderName)
          setError(err.message)
        } else if (err instanceof FolderFileMissingError) {
          setError(err.message)
        } else {
          setError(
            err instanceof Error ? err.message : 'Unable to load source EPUB.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoadingBlob(false)
        }
      }
    }

    void loadBlob()
    return () => {
      cancelled = true
    }
  }, [book, preloadedBlob])

  useEffect(() => {
    if (!sourceBlob) return
    let cancelled = false

    const buildDoc = async () => {
      try {
        const result = await buildPrintableHtmlFromEpub(sourceBlob, options)
        if (cancelled) return
        setPrepared(result)
        setError(null)
      } catch (err: unknown) {
        if (cancelled) return
        setPrepared(null)
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to prepare print-ready layout from this EPUB.',
        )
      } finally {
        if (!cancelled) {
          setPreparing(false)
        }
      }
    }

    void buildDoc()
    return () => {
      cancelled = true
    }
  }, [sourceBlob, options])

  const updateOption = <K extends keyof PdfExportOptions>(
    key: K,
    value: PdfExportOptions[K],
  ) => {
    setPreparing(true)
    setOptions((prev) => ({ ...prev, [key]: value }))
  }

  const handleGrantPermission = useCallback(async () => {
    setLoadingBlob(true)
    setError(null)
    try {
      const file = await readMountedBookFile(book, { requestPermission: true })
      setSourceBlob(file)
      setPermissionFolder(null)
      setPreparing(true)
    } catch (err: unknown) {
      if (err instanceof FolderPermissionError) {
        setPermissionFolder(err.folderName)
        setError(
          `Permission was not granted for "${err.folderName}". Allow read access to export this EPUB.`,
        )
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to read EPUB from mounted folder.',
        )
      }
    } finally {
      setLoadingBlob(false)
    }
  }, [book])

  const handlePrint = async () => {
    if (!prepared || printing) return
    setPrinting(true)
    setError(null)
    try {
      await triggerSandboxedPrint(prepared.html)
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to open browser print dialog.',
      )
    } finally {
      setPrinting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-bg/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="epub-to-pdf-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-forest-border bg-forest-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-forest-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-forest-accent/30 bg-forest-accent/15 text-forest-accent-hover">
              <FileOutput className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="epub-to-pdf-modal-title"
                className="text-sm font-semibold text-forest-text"
              >
                Export Print-Ready PDF
              </h2>
              <p className="text-xs text-forest-muted">
                Crisp offline vector pagination via sandboxed print engine
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="rounded-lg p-1.5 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="rounded-xl border border-forest-border bg-forest-bg/70 p-3.5">
            <p className="truncate text-sm font-semibold text-forest-text">
              {prepared?.title ?? book.title}
            </p>
            <p className="truncate text-xs text-forest-muted">
              {prepared?.author ?? book.author}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] tabular-nums text-forest-muted">
              {loadingBlob || preparing ? (
                <span className="inline-flex items-center gap-1.5 text-forest-accent-hover">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {loadingBlob ? 'Loading EPUB…' : 'Paginating chapters…'}
                </span>
              ) : prepared ? (
                <>
                  <span className="rounded bg-forest-elevated px-2 py-0.5">
                    {prepared.chapterCount}{' '}
                    {prepared.chapterCount === 1 ? 'chapter' : 'chapters'}
                  </span>
                  <span className="rounded bg-forest-elevated px-2 py-0.5">
                    ~{prepared.estimatedPages} pages
                  </span>
                  {prepared.inlinedImageCount > 0 && (
                    <span className="rounded bg-forest-elevated px-2 py-0.5">
                      {prepared.inlinedImageCount} images embedded
                    </span>
                  )}
                </>
              ) : null}
            </div>
          </div>

          {permissionFolder && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-forest-accent/30 bg-forest-surface/30 px-3.5 py-2.5 text-xs text-forest-text">
              <span>
                Read access required for <strong>{permissionFolder}</strong>
              </span>
              <button
                type="button"
                disabled={loadingBlob}
                onClick={() => void handleGrantPermission()}
                className="inline-flex items-center gap-1.5 rounded-md bg-forest-accent px-2.5 py-1 font-medium text-forest-bg hover:bg-forest-accent-hover disabled:opacity-50"
              >
                <FolderKey className="h-3.5 w-3.5" />
                Grant Read Access
              </button>
            </div>
          )}

          {error && !permissionFolder && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-100"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-forest-muted">Page Size</span>
              <select
                value={options.pageSize}
                onChange={(e) =>
                  updateOption('pageSize', e.target.value as PdfPageSize)
                }
                className="w-full rounded-lg border border-forest-border bg-forest-bg px-2.5 py-2 text-xs text-forest-text outline-none focus:border-forest-accent"
              >
                <option value="A4">A4</option>
                <option value="Letter">US Letter</option>
                <option value="6x9">6&quot; × 9&quot; Book</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-forest-muted">Margins</span>
              <select
                value={options.margins}
                onChange={(e) =>
                  updateOption('margins', e.target.value as PdfMarginPreset)
                }
                className="w-full rounded-lg border border-forest-border bg-forest-bg px-2.5 py-2 text-xs text-forest-text outline-none focus:border-forest-accent"
              >
                <option value="compact">Compact</option>
                <option value="standard">Standard</option>
                <option value="wide">Wide</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-forest-muted">Font Family</span>
              <select
                value={options.fontFamily}
                onChange={(e) =>
                  updateOption('fontFamily', e.target.value as PdfFontFamily)
                }
                className="w-full rounded-lg border border-forest-border bg-forest-bg px-2.5 py-2 text-xs text-forest-text outline-none focus:border-forest-accent"
              >
                <option value="literary">Literary Serif</option>
                <option value="serif">Classic Serif</option>
                <option value="sans">Clean Sans</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs">
              <span className="flex justify-between font-medium text-forest-muted">
                <span>Font Size</span>
                <span className="tabular-nums text-forest-accent-hover">
                  {options.fontSizePt}pt
                </span>
              </span>
              <input
                type="range"
                min={10}
                max={13}
                step={0.5}
                value={options.fontSizePt}
                onChange={(e) =>
                  updateOption('fontSizePt', Number(e.target.value))
                }
                className="w-full accent-forest-accent"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="flex justify-between font-medium text-forest-muted">
                <span>Line Height</span>
                <span className="tabular-nums text-forest-accent-hover">
                  {options.lineHeight.toFixed(2)}
                </span>
              </span>
              <input
                type="range"
                min={1.3}
                max={1.9}
                step={0.05}
                value={options.lineHeight}
                onChange={(e) =>
                  updateOption('lineHeight', Number(e.target.value))
                }
                className="w-full accent-forest-accent"
              />
            </label>
          </div>

          <div className="space-y-2 rounded-xl border border-forest-border bg-forest-bg/60 p-3 text-xs">
            {(
              [
                { key: 'includeCover', label: 'Include Cover Page' },
                { key: 'includeToc', label: 'Include Table of Contents' },
                {
                  key: 'chapterPageBreaks',
                  label: 'Start Each Chapter on a New Page',
                },
              ] as Array<{
                key: 'includeCover' | 'includeToc' | 'chapterPageBreaks'
                label: string
              }>
            ).map((toggle) => (
              <label
                key={toggle.key}
                className="flex cursor-pointer items-center gap-2.5 text-forest-text"
              >
                <input
                  type="checkbox"
                  checked={options[toggle.key]}
                  onChange={() =>
                    updateOption(toggle.key, !options[toggle.key])
                  }
                  className="accent-forest-accent"
                />
                <span>{toggle.label}</span>
              </label>
            ))}
          </div>

          <p className="text-[11px] text-forest-muted">
            Choose &ldquo;Save as PDF&rdquo; in your browser&apos;s print dialog
            for crisp vector text. Content runs inside a script-disabled frame.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-forest-border bg-forest-bg/60 px-5 py-3.5">
          <button
            type="button"
            disabled={!prepared || preparing}
            onClick={() =>
              prepared && downloadPrintableHtml(prepared.title, prepared.html)
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-forest-border bg-forest-surface px-3 py-2 text-xs font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Download Print HTML (.html)
          </button>

          <button
            type="button"
            disabled={!prepared || preparing || printing}
            onClick={() => void handlePrint()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-forest-accent px-4 py-2 text-xs font-semibold text-forest-bg transition-colors hover:bg-forest-accent-hover disabled:opacity-50"
          >
            {printing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Printer className="h-3.5 w-3.5" />
            )}
            Print / Save as PDF
          </button>
        </div>
      </div>
    </div>
  )
}
