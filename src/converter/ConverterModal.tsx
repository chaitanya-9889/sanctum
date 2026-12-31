import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  FolderKey,
  Library,
  Loader2,
  ScanText,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react'
import { sanitizeText } from '../security/sanitizer'
import {
  FolderFileMissingError,
  FolderPermissionError,
  readMountedBookFile,
} from '../storage/folderMount'
import { binaryStorage } from '../storage/opfs'
import type { BookRecord } from '../types/book'
import { convertDocumentToEpub } from './docToEpub'
import {
  deleteOcrLanguagePack,
  listStoredOcrLanguages,
  probeSelfHostedOcrModel,
  saveOcrLanguagePack,
  type StoredOcrLanguage,
} from './ocrModelStorage'
import { convertScannedPdfToEpub } from './pdfOcr'
import { convertPdfToEpub } from './pdfToEpub'
import {
  DEFAULT_PDF_CONVERSION_OPTIONS,
  type ConversionProgress,
  type ConversionStats,
  type PdfConversionOptions,
} from './types'

export interface ConverterModalProps {
  preloadedBook?: BookRecord | null
  preloadedBlob?: Blob | null
  onImportConverted: (file: File) => Promise<BookRecord | undefined>
  onOpenBook?: (book: BookRecord) => void
  onClose: () => void
}

interface CompletedConversion {
  file: File
  blob: Blob
  fileName: string
  chapterCount: number
  wordCount: number
  stats: ConversionStats | null
  isPdf: boolean
}

const ACCEPTED_EXTENSIONS = ['.pdf', '.md', '.markdown', '.docx', '.txt']

function isSupportedConverterFile(name: string): boolean {
  const lower = name.toLowerCase()
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext))
}

function isPdfFileName(name: string): boolean {
  return name.toLowerCase().endsWith('.pdf')
}

function deriveTitleFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
  return sanitizeText(base) || 'Converted Book'
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  return `${(kb / 1024).toFixed(2)} MB`
}

function triggerEpubDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 0)
  }
}

export function ConverterModal({
  preloadedBook = null,
  preloadedBlob = null,
  onImportConverted,
  onOpenBook,
  onClose,
}: ConverterModalProps) {
  const isPreloadedMode = Boolean(preloadedBook)
  const needsAsyncBlobLoad = Boolean(preloadedBook && !preloadedBlob)

  const [sourceFile, setSourceFile] = useState<File | null>(null)
  const [resolvedPreloadBlob, setResolvedPreloadBlob] = useState<Blob | null>(
    preloadedBlob,
  )
  const [loadingPreload, setLoadingPreload] = useState(needsAsyncBlobLoad)
  const [preloadPermissionFolder, setPreloadPermissionFolder] = useState<
    string | null
  >(null)
  const [preloadError, setPreloadError] = useState<string | null>(null)

  const [title, setTitle] = useState(() =>
    preloadedBook ? sanitizeText(preloadedBook.title) : '',
  )
  const [author, setAuthor] = useState(() =>
    preloadedBook ? sanitizeText(preloadedBook.author) : '',
  )
  const [pdfOptions, setPdfOptions] = useState<PdfConversionOptions>(
    DEFAULT_PDF_CONVERSION_OPTIONS,
  )
  const [showHeuristics, setShowHeuristics] = useState(false)
  const [useOcr, setUseOcr] = useState(false)
  const [selfHostedEngReady, setSelfHostedEngReady] = useState(false)
  const [storedOcrLangs, setStoredOcrLangs] = useState<StoredOcrLanguage[]>([])
  const [ocrLang, setOcrLang] = useState('eng')
  const [ocrModelBusy, setOcrModelBusy] = useState(false)
  const [ocrModelError, setOcrModelError] = useState<string | null>(null)

  const [isDragging, setIsDragging] = useState(false)
  const [converting, setConverting] = useState(false)
  const [progress, setProgress] = useState<ConversionProgress | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [completed, setCompleted] = useState<CompletedConversion | null>(null)
  const [savingToLibrary, setSavingToLibrary] = useState(false)
  const [savedBook, setSavedBook] = useState<BookRecord | null>(null)
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const ocrModelInputRef = useRef<HTMLInputElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      abortRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        abortRef.current?.abort()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [onClose])

  useEffect(() => {
    if (!preloadedBook || preloadedBlob) return
    let cancelled = false

    const loadPreloaded = async () => {
      try {
        const loaded =
          preloadedBook.storageType === 'folder'
            ? await readMountedBookFile(preloadedBook)
            : await binaryStorage.read(preloadedBook.id)
        if (cancelled) return
        if (!loaded) {
          setPreloadError(
            'Source PDF could not be found in local storage. Try re-importing it.',
          )
        } else {
          setResolvedPreloadBlob(loaded)
        }
      } catch (err: unknown) {
        if (cancelled) return
        if (err instanceof FolderPermissionError) {
          setPreloadPermissionFolder(err.folderName)
          setPreloadError(err.message)
        } else if (err instanceof FolderFileMissingError) {
          setPreloadError(err.message)
        } else {
          setPreloadError(
            err instanceof Error ? err.message : 'Unable to load source PDF.',
          )
        }
      } finally {
        if (!cancelled) {
          setLoadingPreload(false)
        }
      }
    }

    void loadPreloaded()
    return () => {
      cancelled = true
    }
  }, [preloadedBook, preloadedBlob])

  const handleGrantPreloadPermission = useCallback(async () => {
    if (!preloadedBook) return
    setLoadingPreload(true)
    setPreloadError(null)
    try {
      const file = await readMountedBookFile(preloadedBook, {
        requestPermission: true,
      })
      setResolvedPreloadBlob(file)
      setPreloadPermissionFolder(null)
    } catch (err: unknown) {
      if (err instanceof FolderPermissionError) {
        setPreloadPermissionFolder(err.folderName)
        setPreloadError(
          `Permission was not granted for "${err.folderName}". Allow read access to convert this PDF.`,
        )
      } else {
        setPreloadError(
          err instanceof Error
            ? err.message
            : 'Unable to read PDF from mounted folder.',
        )
      }
    } finally {
      setLoadingPreload(false)
    }
  }, [preloadedBook])

  const activeIsPdf = isPreloadedMode
    ? preloadedBook?.format === 'pdf'
    : Boolean(sourceFile && isPdfFileName(sourceFile.name))

  useEffect(() => {
    if (!activeIsPdf) return
    let cancelled = false

    const loadOcrAvailability = async () => {
      try {
        const [stored, selfEng] = await Promise.all([
          listStoredOcrLanguages(),
          probeSelfHostedOcrModel('eng'),
        ])
        if (cancelled) return
        setStoredOcrLangs(stored)
        setSelfHostedEngReady(selfEng)
        if (!selfEng && stored.length > 0) {
          setOcrLang((prev) =>
            stored.some((item) => item.lang === prev) ? prev : stored[0].lang,
          )
        }
      } catch {
        // Ignore OCR model inspection errors; user can upload a pack manually.
      }
    }

    void loadOcrAvailability()
    return () => {
      cancelled = true
    }
  }, [activeIsPdf])

  const availableOcrLangs = Array.from(
    new Set([
      ...(selfHostedEngReady ? ['eng'] : []),
      ...storedOcrLangs.map((item) => item.lang),
    ]),
  )
  const selectedOcrReady = availableOcrLangs.includes(ocrLang)

  const hasReadySource = isPreloadedMode
    ? Boolean(resolvedPreloadBlob)
    : Boolean(sourceFile)

  const handleOcrModelUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setOcrModelBusy(true)
    setOcrModelError(null)
    try {
      const saved = await saveOcrLanguagePack(file)
      const next = await listStoredOcrLanguages()
      setStoredOcrLangs(next)
      setOcrLang(saved.lang)
    } catch (err: unknown) {
      setOcrModelError(
        err instanceof Error
          ? err.message
          : 'Failed to save OCR language pack locally.',
      )
    } finally {
      setOcrModelBusy(false)
    }
  }

  const handleDeleteOcrModel = async (lang: string) => {
    setOcrModelBusy(true)
    setOcrModelError(null)
    try {
      await deleteOcrLanguagePack(lang)
      const next = await listStoredOcrLanguages()
      setStoredOcrLangs(next)
      if (ocrLang === lang) {
        if (selfHostedEngReady) {
          setOcrLang('eng')
        } else if (next.length > 0) {
          setOcrLang(next[0].lang)
        }
      }
    } finally {
      setOcrModelBusy(false)
    }
  }

  const handleSelectExternalFile = useCallback((file: File | undefined) => {
    if (!file) return
    if (!isSupportedConverterFile(file.name)) {
      setError(
        `Unsupported file "${sanitizeText(file.name)}". Choose PDF, MD, DOCX, or TXT.`,
      )
      return
    }
    setError(null)
    setCompleted(null)
    setSavedBook(null)
    setSaveFeedback(null)
    setSourceFile(file)
    setTitle(deriveTitleFromFileName(file.name))
    setAuthor('')
  }, [])

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    handleSelectExternalFile(event.target.files?.[0])
    event.target.value = ''
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    if (isPreloadedMode || converting) return
    handleSelectExternalFile(event.dataTransfer.files[0])
  }

  const handleCancelConversion = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setConverting(false)
    setProgress(null)
  }

  const handleConvert = async () => {
    if (converting || !hasReadySource) return

    const controller = new AbortController()
    abortRef.current = controller
    setConverting(true)
    setError(null)
    setCompleted(null)
    setSavedBook(null)
    setSaveFeedback(null)

    const safeTitle =
      sanitizeText(title) ||
      (preloadedBook ? sanitizeText(preloadedBook.title) : '') ||
      (sourceFile ? deriveTitleFromFileName(sourceFile.name) : 'Converted Book')
    const safeAuthor = sanitizeText(author) || 'Unknown Author'

    try {
      if (activeIsPdf) {
        const pdfSource = isPreloadedMode ? resolvedPreloadBlob : sourceFile
        if (!pdfSource) {
          throw new Error('Source PDF is not loaded.')
        }
        setProgress({
          stage: useOcr ? 'ocr' : 'extracting',
          current: 0,
          total: 0,
          message: useOcr
            ? 'Preparing offline OCR engine…'
            : 'Loading PDF extraction worker…',
        })
        const result = useOcr
          ? await convertScannedPdfToEpub(
              pdfSource,
              safeTitle,
              safeAuthor,
              pdfOptions,
              ocrLang,
              (nextProgress) => setProgress(nextProgress),
              controller.signal,
            )
          : await convertPdfToEpub(
              pdfSource,
              safeTitle,
              safeAuthor,
              pdfOptions,
              (nextProgress) => setProgress(nextProgress),
              controller.signal,
            )
        if (controller.signal.aborted) return
        setCompleted({
          file: result.file,
          blob: result.blob,
          fileName: result.file.name,
          chapterCount: result.chapterCount,
          wordCount: result.wordCount,
          stats: result.stats,
          isPdf: true,
        })
      } else {
        if (!sourceFile) {
          throw new Error('Choose a file to convert.')
        }
        setProgress({
          stage: 'packaging',
          current: 1,
          total: 1,
          message: 'Converting document to reflowable EPUB 3…',
        })
        const result = await convertDocumentToEpub(
          sourceFile,
          safeTitle,
          safeAuthor,
        )
        if (controller.signal.aborted) return
        setCompleted({
          file: result.file,
          blob: result.blob,
          fileName: result.fileName,
          chapterCount: result.chapterCount,
          wordCount: result.wordCount,
          stats: null,
          isPdf: false,
        })
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        setError('Conversion cancelled.')
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to convert file to EPUB 3.',
        )
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null
      }
      setConverting(false)
      setProgress(null)
    }
  }

  const handleSaveToLibrary = async () => {
    if (!completed || savingToLibrary || savedBook) return
    setSavingToLibrary(true)
    setSaveFeedback(null)
    try {
      const imported = await onImportConverted(completed.file)
      if (imported) {
        setSavedBook(imported)
        setSaveFeedback('Saved to your Sanctum library.')
      } else {
        setSaveFeedback(
          'File may already exist in your library (skipped by SHA-256 deduplication).',
        )
      }
    } catch (err: unknown) {
      setSaveFeedback(
        err instanceof Error ? err.message : 'Unable to save EPUB to library.',
      )
    } finally {
      setSavingToLibrary(false)
    }
  }

  const handleResetExternal = () => {
    abortRef.current?.abort()
    setSourceFile(null)
    setTitle('')
    setAuthor('')
    setCompleted(null)
    setError(null)
    setSavedBook(null)
    setSaveFeedback(null)
    setProgress(null)
  }

  const progressPercent =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.current / progress.total) * 100))
      : progress?.stage === 'analyzing'
        ? 72
        : progress?.stage === 'packaging'
          ? 90
          : 15

  const togglePdfOption = (key: keyof PdfConversionOptions) => {
    setPdfOptions((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-bg/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="converter-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          abortRef.current?.abort()
          onClose()
        }
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-forest-border bg-forest-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-forest-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-forest-accent/30 bg-forest-accent/15 text-forest-accent-hover">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="converter-modal-title"
                className="text-sm font-semibold text-forest-text"
              >
                {isPreloadedMode
                  ? 'Convert PDF to Reflowable EPUB 3'
                  : 'Convert Document to EPUB 3'}
              </h2>
              <p className="text-xs text-forest-muted">
                100% local in-browser conversion — files never leave your device
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort()
              onClose()
            }}
            aria-label="Close converter"
            className="rounded-lg p-1.5 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.md,.markdown,.docx,.txt"
            onChange={handleFileInputChange}
            className="hidden"
          />
          <input
            ref={ocrModelInputRef}
            type="file"
            accept=".traineddata,.gz"
            onChange={(event) => void handleOcrModelUpload(event)}
            className="hidden"
          />

          {isPreloadedMode && preloadedBook && (
            <div className="rounded-xl border border-forest-border bg-forest-bg/70 p-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-forest-text">
                    {preloadedBook.title}
                  </p>
                  <p className="truncate text-xs text-forest-muted">
                    {preloadedBook.fileName} ·{' '}
                    {formatBytes(preloadedBook.fileSize)}
                    {preloadedBook.storageType === 'folder'
                      ? ' · Linked folder file'
                      : ''}
                  </p>
                </div>
              </div>

              {loadingPreload && (
                <div className="mt-3 flex items-center gap-2 text-xs text-forest-accent-hover">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Loading source PDF…</span>
                </div>
              )}

              {preloadPermissionFolder && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-forest-accent/30 bg-forest-surface/30 px-3 py-2 text-xs text-forest-text">
                  <span>
                    Read access needed for{' '}
                    <strong>{preloadPermissionFolder}</strong>
                  </span>
                  <button
                    type="button"
                    disabled={loadingPreload}
                    onClick={() => void handleGrantPreloadPermission()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-forest-accent px-2.5 py-1 font-medium text-forest-bg hover:bg-forest-accent-hover disabled:opacity-50"
                  >
                    <FolderKey className="h-3.5 w-3.5" />
                    Grant Read Access
                  </button>
                </div>
              )}

              {preloadError && !preloadPermissionFolder && (
                <p className="mt-2.5 text-xs text-amber-300">{preloadError}</p>
              )}
            </div>
          )}

          {!isPreloadedMode && !completed && (
            <div
              onDragOver={(event) => {
                event.preventDefault()
                if (!converting) setIsDragging(true)
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
                isDragging
                  ? 'border-forest-accent bg-forest-accent/10'
                  : sourceFile
                    ? 'border-forest-border bg-forest-bg/70'
                    : 'border-forest-border bg-forest-bg/40 hover:border-forest-accent/60'
              }`}
            >
              {sourceFile ? (
                <div className="flex items-center justify-between gap-3 text-left">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-forest-accent/15 text-forest-accent-hover">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-forest-text">
                        {sourceFile.name}
                      </p>
                      <p className="text-xs text-forest-muted">
                        {formatBytes(sourceFile.size)} ·{' '}
                        {activeIsPdf
                          ? 'PDF layout reconstruction'
                          : 'Reflowable document conversion'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={converting}
                    onClick={() => fileInputRef.current?.click()}
                    className="shrink-0 rounded-lg border border-forest-border px-2.5 py-1 text-xs text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text disabled:opacity-40"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center gap-2 focus:outline-none"
                >
                  <Upload className="h-6 w-6 text-forest-accent" />
                  <span className="text-sm font-medium text-forest-text">
                    Drop a file or click to browse
                  </span>
                  <span className="text-xs text-forest-muted">
                    Supports PDF, Markdown (.md), Word (.docx), and Plain Text
                    (.txt)
                  </span>
                </button>
              )}
            </div>
          )}

          {!completed && (hasReadySource || isPreloadedMode) && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-forest-muted">Book Title</span>
                <input
                  type="text"
                  value={title}
                  disabled={converting}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Derived from filename"
                  className="w-full rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent disabled:opacity-50"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-forest-muted">Author</span>
                <input
                  type="text"
                  value={author}
                  disabled={converting}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="Unknown Author"
                  className="w-full rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent disabled:opacity-50"
                />
              </label>
            </div>
          )}

          {!completed && activeIsPdf && (
            <div className="rounded-xl border border-forest-border bg-forest-bg/60">
              <button
                type="button"
                onClick={() => setShowHeuristics((prev) => !prev)}
                aria-expanded={showHeuristics}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-forest-text transition-colors hover:bg-forest-surface/70"
              >
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-forest-accent" />
                  PDF Layout Heuristics
                </span>
                {showHeuristics ? (
                  <ChevronDown className="h-4 w-4 text-forest-muted" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-forest-muted" />
                )}
              </button>

              {showHeuristics && (
                <div className="grid grid-cols-1 gap-2 border-t border-forest-border px-3.5 py-3 sm:grid-cols-2">
                  {(
                    [
                      {
                        key: 'stripHeadersFooters',
                        label: 'Strip headers & footers',
                        desc: 'Remove recurring margins & page numbers',
                      },
                      {
                        key: 'detectMultiColumn',
                        label: 'Detect multi-column',
                        desc: 'Sort 2-column academic PDFs properly',
                      },
                      {
                        key: 'repairHyphenation',
                        label: 'Repair hyphenation',
                        desc: 'Rejoin wrapped end-of-line words',
                      },
                      {
                        key: 'splitChaptersByHeadings',
                        label: 'Split chapters by headings',
                        desc: 'Use font-size mode & PDF outline',
                      },
                    ] as Array<{
                      key: keyof PdfConversionOptions
                      label: string
                      desc: string
                    }>
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-forest-border/80 bg-forest-surface/60 p-2.5 text-xs transition-colors hover:border-forest-border"
                    >
                      <input
                        type="checkbox"
                        checked={pdfOptions[item.key]}
                        disabled={converting}
                        onChange={() => togglePdfOption(item.key)}
                        className="mt-0.5 accent-forest-accent"
                      />
                      <span>
                        <span className="block font-medium text-forest-text">
                          {item.label}
                        </span>
                        <span className="block text-[11px] text-forest-muted">
                          {item.desc}
                        </span>
                      </span>
                    </label>
                  ))}

                  <div className="col-span-full space-y-2.5 rounded-lg border border-forest-border/90 bg-forest-surface/75 p-3 text-xs">
                    <label className="flex cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={useOcr}
                        disabled={converting}
                        onChange={() => setUseOcr((prev) => !prev)}
                        className="mt-0.5 accent-forest-accent"
                      />
                      <span className="flex-1">
                        <span className="inline-flex items-center gap-1.5 font-medium text-forest-text">
                          <ScanText className="h-3.5 w-3.5 text-forest-accent" />
                          Offline OCR (Scanned PDFs)
                        </span>
                        <span className="block text-[11px] text-forest-muted">
                          Self-hosted local Tesseract WASM — zero external CDN
                          downloads. Off by default for fast digital PDFs.
                        </span>
                      </span>
                    </label>

                    {useOcr && (
                      <div className="space-y-2 border-t border-forest-border pt-2.5">
                        {availableOcrLangs.length > 0 ? (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                Ready: {ocrLang} (Offline)
                              </span>
                              {availableOcrLangs.length > 1 && (
                                <select
                                  aria-label="OCR language pack"
                                  value={ocrLang}
                                  disabled={converting}
                                  onChange={(e) => setOcrLang(e.target.value)}
                                  className="rounded border border-forest-border bg-forest-bg px-2 py-0.5 text-[11px] text-forest-text outline-none focus:border-forest-accent"
                                >
                                  {availableOcrLangs.map((code) => (
                                    <option key={code} value={code}>
                                      {code}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={ocrModelBusy || converting}
                                onClick={() => ocrModelInputRef.current?.click()}
                                className="rounded border border-forest-border px-2 py-0.5 text-[11px] text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text disabled:opacity-40"
                              >
                                + Add pack
                              </button>
                              {storedOcrLangs.some(
                                (item) => item.lang === ocrLang,
                              ) && (
                                <button
                                  type="button"
                                  disabled={ocrModelBusy || converting}
                                  onClick={() =>
                                    void handleDeleteOcrModel(ocrLang)
                                  }
                                  title={`Remove stored ${ocrLang} model`}
                                  aria-label={`Remove stored ${ocrLang} OCR model`}
                                  className="rounded p-1 text-forest-muted transition-colors hover:bg-red-500/15 hover:text-red-300 disabled:opacity-40"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-950/25 p-2.5 text-[11px] text-amber-100">
                            <p className="max-w-xs text-amber-100/90">
                              Sanctum stays 100% offline with zero CDN requests.
                              Load a Tesseract language file once (e.g.,{' '}
                              <code className="font-mono text-amber-200">
                                eng.traineddata.gz
                              </code>
                              ) and it saves locally for future OCR runs.
                            </p>
                            <button
                              type="button"
                              disabled={ocrModelBusy || converting}
                              onClick={() => ocrModelInputRef.current?.click()}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-amber-400 px-2.5 py-1.5 font-medium text-forest-bg transition-colors hover:bg-amber-300 disabled:opacity-50"
                            >
                              {ocrModelBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Upload className="h-3 w-3" />
                              )}
                              Load local .traineddata / .traineddata.gz
                            </button>
                          </div>
                        )}

                        {ocrModelError && (
                          <p className="text-[11px] text-red-300">
                            {ocrModelError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {converting && progress && (
            <div
              role="status"
              className="space-y-2.5 rounded-xl border border-forest-accent/30 bg-forest-surface/25 p-3.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-forest-text">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-forest-accent" />
                  {progress.message}
                </span>
                <span className="tabular-nums text-forest-accent-hover">
                  {progressPercent}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-forest-elevated">
                <div
                  className="h-full rounded-full bg-forest-accent-hover transition-[width] duration-200"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-100"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {completed && (
            <div className="space-y-3">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-emerald-100">
                    EPUB 3 ready
                  </p>
                  <p className="mt-0.5 truncate text-xs text-emerald-200/80">
                    {completed.fileName} · {formatBytes(completed.blob.size)} ·{' '}
                    {completed.chapterCount}{' '}
                    {completed.chapterCount === 1 ? 'chapter' : 'chapters'} ·{' '}
                    {completed.wordCount.toLocaleString()} words
                  </p>
                </div>
              </div>

              {completed.stats?.isLikelyScanned && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3.5 text-xs text-amber-100"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="flex-1">
                    <p className="font-semibold text-amber-200">
                      This PDF appears to be image-scanned
                    </p>
                    <p className="mt-0.5 text-amber-100/80">
                      Average extracted text was only{' '}
                      {Math.round(completed.stats.avgCharsPerPage)} chars/page.
                      Retry with self-hosted offline OCR to reconstruct text
                      locally.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setCompleted(null)
                        setError(null)
                        setSavedBook(null)
                        setSaveFeedback(null)
                        setUseOcr(true)
                        setShowHeuristics(true)
                      }}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-amber-400 px-2.5 py-1 font-medium text-forest-bg transition-colors hover:bg-amber-300"
                    >
                      <ScanText className="h-3.5 w-3.5" />
                      Retry with Offline OCR
                    </button>
                  </div>
                </div>
              )}

              {completed.stats && (
                <section
                  aria-label="Layout reconstruction report"
                  className="rounded-xl border border-forest-border bg-forest-bg/70 p-3.5"
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-forest-muted">
                      Layout Reconstruction Report
                    </h3>
                    <span className="text-[11px] tabular-nums text-forest-dim">
                      {completed.stats.elapsedMs} ms
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                    {[
                      {
                        label: 'Body font mode',
                        value: `${completed.stats.bodyFontSizePt} pt`,
                      },
                      {
                        label: 'Headers / footers stripped',
                        value: String(completed.stats.headersFootersStripped),
                      },
                      {
                        label: 'Multi-column pages',
                        value: String(completed.stats.multiColumnPagesDetected),
                      },
                      {
                        label: 'Hyphens repaired',
                        value: String(completed.stats.hyphensRepaired),
                      },
                      {
                        label: 'Chapters detected',
                        value: String(completed.stats.chaptersDetected),
                      },
                      {
                        label: 'Paragraphs rebuilt',
                        value: String(completed.stats.paragraphsReconstructed),
                      },
                      ...(completed.stats.ocrPagesProcessed !== undefined
                        ? [
                            {
                              label: 'OCR Pages',
                              value: String(completed.stats.ocrPagesProcessed),
                            },
                          ]
                        : []),
                    ].map((metric) => (
                      <div
                        key={metric.label}
                        className="rounded-lg border border-forest-border/80 bg-forest-surface/70 px-2.5 py-2"
                      >
                        <p className="text-[11px] text-forest-muted">
                          {metric.label}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold tabular-nums text-forest-text">
                          {metric.value}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {saveFeedback && (
                <p
                  role="status"
                  className="text-xs text-forest-accent-hover"
                >
                  {saveFeedback}
                </p>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-forest-border bg-forest-bg/60 px-5 py-3.5">
          {converting ? (
            <>
              <span className="text-xs text-forest-muted">
                Processing locally…
              </span>
              <button
                type="button"
                onClick={handleCancelConversion}
                className="rounded-lg border border-forest-border bg-forest-surface px-3.5 py-2 text-xs font-medium text-forest-text transition-colors hover:bg-forest-elevated"
              >
                Cancel
              </button>
            </>
          ) : completed ? (
            <>
              <div className="flex items-center gap-2">
                {!isPreloadedMode && (
                  <button
                    type="button"
                    onClick={handleResetExternal}
                    className="rounded-lg border border-forest-border px-3 py-2 text-xs font-medium text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
                  >
                    Convert Another
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    triggerEpubDownload(completed.blob, completed.fileName)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-forest-border bg-forest-surface px-3 py-2 text-xs font-medium text-forest-text transition-colors hover:border-forest-border hover:bg-forest-elevated"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .epub
                </button>
              </div>

              <div className="flex items-center gap-2">
                {savedBook && onOpenBook ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenBook(savedBook)
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-forest-bg transition-colors hover:bg-emerald-400"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Open EPUB
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={savingToLibrary || Boolean(savedBook)}
                    onClick={() => void handleSaveToLibrary()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-forest-accent px-3.5 py-2 text-xs font-semibold text-forest-bg transition-colors hover:bg-forest-accent-hover disabled:opacity-60"
                  >
                    {savingToLibrary ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Library className="h-3.5 w-3.5" />
                    )}
                    {savedBook ? 'Saved' : 'Save to Library'}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-forest-border px-3 py-2 text-xs font-medium text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
              >
                Close
              </button>
              <button
                type="button"
                disabled={
                  !hasReadySource ||
                  loadingPreload ||
                  (activeIsPdf && useOcr && !selectedOcrReady)
                }
                onClick={() => void handleConvert()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-forest-accent px-4 py-2 text-xs font-semibold text-forest-bg transition-colors hover:bg-forest-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                Convert to EPUB
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
