import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Globe,
  Home,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react'
import { sanitizeText } from '../security/sanitizer'
import {
  deleteOpdsCatalog,
  listOpdsCatalogs,
  saveOpdsCatalog,
} from '../storage/db'
import type { BookRecord, ImportResult } from '../types/book'
import type {
  OpdsAcquisitionLink,
  OpdsCatalogKind,
  OpdsCatalogRecord,
  OpdsEntry,
  OpdsFeedPage,
} from '../types/study'
import {
  buildCatalogSearchUrl,
  BUILT_IN_OPDS_CATALOGS,
  downloadOpdsBook,
  fetchOpdsFeed,
  fetchSafeThumbnailObjectUrl,
  OpdsFetchError,
} from './opdsClient'
import { parseCatalogResponse, validateCatalogUrl } from './opdsParser'

interface OpdsCatalogModalProps {
  onImportBookFile: (file: File) => Promise<ImportResult>
  onOpenBook: (book: BookRecord) => void
  onClose: () => void
}

type EntryActionState =
  | { status: 'downloading' }
  | { status: 'imported'; book: BookRecord }
  | { status: 'duplicate'; message: string }
  | { status: 'error'; message: string }

interface HistoryItem {
  url: string
  title: string
}

function SafeEntryCover({
  entry,
  thumbUrl,
}: {
  entry: OpdsEntry
  thumbUrl?: string
}) {
  if (thumbUrl) {
    return (
      <img
        src={thumbUrl}
        alt=""
        className="h-24 w-16 shrink-0 rounded-md border border-forest-border/80 object-cover"
      />
    )
  }
  const initial = (entry.title.trim()[0] || '?').toUpperCase()
  return (
    <div
      aria-hidden="true"
      className="flex h-24 w-16 shrink-0 flex-col items-center justify-center rounded-md border border-forest-border/70 bg-gradient-to-br from-forest-elevated via-[#1a2e25]/70 to-forest-bg p-1 text-center"
    >
      <span className="text-lg font-bold text-forest-accent-hover">{initial}</span>
      <span className="mt-1 font-mono text-[9px] uppercase text-forest-muted">
        {entry.acquisitionLinks[0]?.formatLabel ?? 'BOOK'}
      </span>
    </div>
  )
}

export function OpdsCatalogModal({
  onImportBookFile,
  onOpenBook,
  onClose,
}: OpdsCatalogModalProps) {
  const [customCatalogs, setCustomCatalogs] = useState<OpdsCatalogRecord[]>([])
  const [activeCatalogId, setActiveCatalogId] = useState<string>(
    BUILT_IN_OPDS_CATALOGS[0].id,
  )
  const [feed, setFeed] = useState<OpdsFeedPage | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<{
    message: string
    isCorsOrNetwork: boolean
    url: string
  } | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [entryStates, setEntryStates] = useState<Record<string, EntryActionState>>(
    {},
  )
  const [thumbMap, setThumbMap] = useState<Record<string, string>>({})
  const [showAddForm, setShowAddForm] = useState(false)
  const [newName, setNewName] = useState('')
  const [newUrl, setNewUrl] = useState('')
  const [newKind, setNewKind] = useState<OpdsCatalogKind>('opds')
  const [newDesc, setNewDesc] = useState('')
  const [addError, setAddError] = useState<string | null>(null)

  const feedAbortRef = useRef<AbortController | null>(null)
  const thumbUrlsRef = useRef<string[]>([])
  const localFeedInputRef = useRef<HTMLInputElement | null>(null)

  const allCatalogs = useMemo(
    () => [...BUILT_IN_OPDS_CATALOGS, ...customCatalogs],
    [customCatalogs],
  )

  const activeCatalog = useMemo(
    () =>
      allCatalogs.find((cat) => cat.id === activeCatalogId) ??
      BUILT_IN_OPDS_CATALOGS[0],
    [activeCatalogId, allCatalogs],
  )

  const revokeAllThumbnails = useCallback(() => {
    for (const url of thumbUrlsRef.current) {
      URL.revokeObjectURL(url)
    }
    thumbUrlsRef.current = []
  }, [])

  const loadFeedUrl = useCallback(
    async (
      url: string,
      kind: OpdsCatalogKind,
      options?: { pushHistory?: boolean; resetHistory?: boolean },
    ) => {
      feedAbortRef.current?.abort()
      const controller = new AbortController()
      feedAbortRef.current = controller

      setLoading(true)
      setError(null)
      revokeAllThumbnails()
      setThumbMap({})

      try {
        const nextFeed = await fetchOpdsFeed(url, kind, controller.signal)
        if (controller.signal.aborted) return
        setFeed(nextFeed)
        if (options?.resetHistory) {
          setHistory([{ url: nextFeed.url, title: nextFeed.title }])
        } else if (options?.pushHistory) {
          setHistory((prev) => [
            ...prev,
            { url: nextFeed.url, title: nextFeed.title },
          ])
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (err instanceof OpdsFetchError) {
          setError({
            message: err.message,
            isCorsOrNetwork: err.isCorsOrNetwork,
            url,
          })
        } else {
          setError({
            message:
              err instanceof Error
                ? err.message
                : 'Failed to load catalog feed.',
            isCorsOrNetwork: false,
            url,
          })
        }
      } finally {
        if (feedAbortRef.current === controller) {
          setLoading(false)
        }
      }
    },
    [revokeAllThumbnails],
  )

  // Load saved custom catalogs and kick off initial built-in feed load.
  useEffect(() => {
    let cancelled = false
    const init = async () => {
      const saved = await listOpdsCatalogs().catch(() => [])
      if (cancelled) return
      setCustomCatalogs(saved)
      await loadFeedUrl(
        BUILT_IN_OPDS_CATALOGS[0].url,
        BUILT_IN_OPDS_CATALOGS[0].kind,
        { resetHistory: true },
      )
    }
    void init()
    return () => {
      cancelled = true
      feedAbortRef.current?.abort()
      revokeAllThumbnails()
    }
  }, [loadFeedUrl, revokeAllThumbnails])

  // Fetch entry thumbnails via credentials-omitted fetch() into revocable blob: URLs.
  useEffect(() => {
    if (!feed || feed.entries.length === 0) return
    const controller = new AbortController()
    const created: string[] = []
    const candidates = feed.entries
      .filter((entry) => Boolean(entry.thumbnailUrl))
      .slice(0, 24)

    const run = async () => {
      for (const entry of candidates) {
        if (controller.signal.aborted || !entry.thumbnailUrl) return
        const objectUrl = await fetchSafeThumbnailObjectUrl(
          entry.thumbnailUrl,
          controller.signal,
        )
        if (!objectUrl) continue
        if (controller.signal.aborted) {
          URL.revokeObjectURL(objectUrl)
          return
        }
        created.push(objectUrl)
        thumbUrlsRef.current.push(objectUrl)
        setThumbMap((prev) => ({ ...prev, [entry.id]: objectUrl }))
      }
    }

    void run()
    return () => {
      controller.abort()
      for (const url of created) {
        URL.revokeObjectURL(url)
      }
      thumbUrlsRef.current = thumbUrlsRef.current.filter(
        (url) => !created.includes(url),
      )
    }
  }, [feed])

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

  const handleSelectCatalog = (catalog: OpdsCatalogRecord) => {
    setActiveCatalogId(catalog.id)
    setSearchQuery('')
    void loadFeedUrl(catalog.url, catalog.kind, { resetHistory: true })
  }

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault()
    const searchUrl = buildCatalogSearchUrl(feed, activeCatalog, searchQuery)
    if (searchUrl) {
      void loadFeedUrl(searchUrl, activeCatalog.kind, { pushHistory: true })
    }
  }

  const handleBack = () => {
    if (history.length <= 1) return
    const nextHistory = history.slice(0, -1)
    const target = nextHistory[nextHistory.length - 1]
    setHistory(nextHistory)
    void loadFeedUrl(target.url, activeCatalog.kind)
  }

  const handleHome = () => {
    setSearchQuery('')
    void loadFeedUrl(activeCatalog.url, activeCatalog.kind, {
      resetHistory: true,
    })
  }

  const handleAddCatalog = async (event: FormEvent) => {
    event.preventDefault()
    setAddError(null)
    const cleanName = sanitizeText(newName).trim()
    if (!cleanName) {
      setAddError('Enter a catalog name.')
      return
    }
    let validatedUrl: string
    try {
      validatedUrl = validateCatalogUrl(newUrl)
    } catch (err: unknown) {
      setAddError(err instanceof Error ? err.message : 'Invalid catalog URL.')
      return
    }

    const record: OpdsCatalogRecord = {
      id: `custom-${crypto.randomUUID()}`,
      name: cleanName,
      url: validatedUrl,
      description: newDesc.trim() ? sanitizeText(newDesc).trim() : undefined,
      kind: newKind,
      isBuiltIn: false,
      createdAt: Date.now(),
    }
    await saveOpdsCatalog(record)
    setCustomCatalogs((prev) => [...prev, record])
    setNewName('')
    setNewUrl('')
    setNewDesc('')
    setShowAddForm(false)
    handleSelectCatalog(record)
  }

  const handleDeleteCustomCatalog = async (catalogId: string) => {
    await deleteOpdsCatalog(catalogId)
    setCustomCatalogs((prev) => prev.filter((item) => item.id !== catalogId))
    if (activeCatalogId === catalogId) {
      handleSelectCatalog(BUILT_IN_OPDS_CATALOGS[0])
    }
  }

  const handleLocalFeedFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    feedAbortRef.current?.abort()
    revokeAllThumbnails()
    setThumbMap({})
    setError(null)
    setLoading(true)
    try {
      const text = await file.text()
      const kind: OpdsCatalogKind =
        file.name.toLowerCase().endsWith('.json') &&
        text.includes('"results"')
          ? 'gutendex'
          : 'opds'
      const parsed = parseCatalogResponse(
        text,
        file.type || (file.name.endsWith('.json') ? 'application/json' : 'application/xml'),
        'https://localhost/',
        kind,
      )
      setFeed({ ...parsed, title: `${parsed.title} (${sanitizeText(file.name)})` })
      setHistory([{ url: 'https://localhost/', title: sanitizeText(file.name) }])
    } catch (err: unknown) {
      setError({
        message:
          err instanceof Error
            ? err.message
            : 'Unable to parse local OPDS feed file.',
        isCorsOrNetwork: false,
        url: 'https://localhost/',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleImportEntry = async (
    entry: OpdsEntry,
    link: OpdsAcquisitionLink,
  ) => {
    setEntryStates((prev) => ({
      ...prev,
      [entry.id]: { status: 'downloading' },
    }))
    try {
      const file = await downloadOpdsBook(link.href, entry.title, link.type)
      const result = await onImportBookFile(file)
      if (result.imported.length > 0) {
        setEntryStates((prev) => ({
          ...prev,
          [entry.id]: { status: 'imported', book: result.imported[0] },
        }))
      } else if (result.duplicates.length > 0) {
        setEntryStates((prev) => ({
          ...prev,
          [entry.id]: {
            status: 'duplicate',
            message: 'Already in your library.',
          },
        }))
      } else if (result.drmSkipped.length > 0) {
        setEntryStates((prev) => ({
          ...prev,
          [entry.id]: {
            status: 'error',
            message: 'Skipped: DRM protection detected.',
          },
        }))
      } else {
        const msg =
          result.errors[0]?.message ??
          result.items[0]?.message ??
          'Import skipped.'
        setEntryStates((prev) => ({
          ...prev,
          [entry.id]: { status: 'error', message: msg },
        }))
      }
    } catch (err: unknown) {
      setEntryStates((prev) => ({
        ...prev,
        [entry.id]: {
          status: 'error',
          message:
            err instanceof Error ? err.message : 'Download failed.',
        },
      }))
    }
  }

  const filteredEntries = useMemo(() => {
    if (!feed) return []
    const q = searchQuery.trim().toLowerCase()
    if (!q) return feed.entries
    return feed.entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(q) ||
        entry.authors.some((a) => a.toLowerCase().includes(q)) ||
        entry.categories.some((c) => c.toLowerCase().includes(q)),
    )
  }, [feed, searchQuery])

  const canServerSearch = Boolean(
    activeCatalog.kind === 'gutendex' || feed?.searchTemplate,
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-bg/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="OPDS Public Catalog Browser"
    >
      <div className="flex h-[min(90vh,780px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-forest-border/80 bg-forest-surface shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-forest-border bg-forest-bg/80 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Globe className="h-5 w-5 text-forest-accent" />
            <div>
              <h2 className="text-sm font-semibold text-forest-text">
                Catalogs (OPDS 1.2 / 2.0)
              </h2>
              <p className="text-[11px] text-forest-muted">
                User-initiated downloads only — passed through SHA-256, DRM check &amp; DOMPurify
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={localFeedInputRef}
              type="file"
              accept=".xml,.atom,.opds,.json"
              onChange={(e) => void handleLocalFeedFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => localFeedInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-forest-border bg-forest-surface px-2.5 py-1.5 text-xs font-medium text-forest-text transition-colors hover:border-forest-accent/50 hover:bg-forest-elevated"
            >
              <Upload className="h-3.5 w-3.5 text-forest-accent" />
              <span className="hidden sm:inline">Load Local Feed</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close catalogs modal"
              className="rounded-lg p-1.5 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <aside className="flex shrink-0 flex-col gap-2 border-b border-forest-border bg-forest-bg/50 p-3 md:w-64 md:border-b-0 md:border-r">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-forest-dim">
                Catalog Sources
              </span>
              <button
                type="button"
                onClick={() => setShowAddForm((open) => !open)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-forest-accent hover:bg-forest-accent/10"
              >
                <Plus className="h-3 w-3" />
                Add Custom
              </button>
            </div>

            {showAddForm && (
              <form
                onSubmit={(e) => void handleAddCatalog(e)}
                className="space-y-2 rounded-xl border border-forest-border bg-forest-surface p-2.5 text-xs"
              >
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Catalog name"
                  className="w-full rounded-md border border-forest-border bg-forest-bg px-2 py-1 text-forest-text outline-none focus:border-forest-accent"
                />
                <input
                  type="url"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://… or http://localhost:8080/opds"
                  className="w-full rounded-md border border-forest-border bg-forest-bg px-2 py-1 text-forest-text outline-none focus:border-forest-accent"
                />
                <select
                  aria-label="Catalog format"
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as OpdsCatalogKind)}
                  className="w-full rounded-md border border-forest-border bg-forest-bg px-2 py-1 text-forest-text outline-none focus:border-forest-accent"
                >
                  <option value="opds">OPDS 1.2 XML / 2.0 JSON</option>
                  <option value="gutendex">Gutendex JSON API</option>
                </select>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Optional note (e.g. Calibre server)"
                  className="w-full rounded-md border border-forest-border bg-forest-bg px-2 py-1 text-forest-text outline-none focus:border-forest-accent"
                />
                {addError && (
                  <p className="text-[11px] text-status-danger">{addError}</p>
                )}
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddForm(false)
                      setAddError(null)
                    }}
                    className="rounded px-2 py-1 text-forest-muted hover:bg-forest-elevated"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded bg-forest-accent px-2.5 py-1 font-medium text-forest-on-accent hover:bg-forest-accent-hover"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            <div className="flex gap-1.5 overflow-x-auto md:flex-col md:overflow-y-auto">
              {allCatalogs.map((cat) => {
                const active = cat.id === activeCatalog.id
                return (
                  <div
                    key={cat.id}
                    className={`flex shrink-0 items-center justify-between gap-1 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors md:shrink ${
                      active
                        ? 'border-forest-accent/50 bg-forest-accent/15 text-forest-text'
                        : 'border-forest-border bg-forest-surface/70 text-forest-muted hover:border-forest-border hover:bg-forest-elevated/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectCatalog(cat)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-medium">{cat.name}</p>
                      {cat.description && (
                        <p className="hidden truncate text-[10px] text-forest-muted md:block">
                          {cat.description}
                        </p>
                      )}
                    </button>
                    {!cat.isBuiltIn && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustomCatalog(cat.id)}
                        aria-label={`Remove ${cat.name}`}
                        title="Remove custom catalog"
                        className="rounded p-1 text-forest-dim hover:bg-status-danger-bg hover:text-status-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </aside>

          <section className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-forest-border bg-forest-surface/60 px-4 py-2.5">
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={handleHome}
                  title="Catalog home"
                  className="inline-flex items-center gap-1 rounded-md border border-forest-border bg-forest-bg px-2 py-1 text-forest-muted hover:border-forest-border hover:text-forest-text"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Home</span>
                </button>
                <button
                  type="button"
                  disabled={history.length <= 1}
                  onClick={handleBack}
                  title="Back"
                  className="inline-flex items-center gap-1 rounded-md border border-forest-border bg-forest-bg px-2 py-1 text-forest-muted hover:border-forest-border hover:text-forest-text disabled:opacity-40"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
                <span className="max-w-[200px] truncate px-1 font-medium text-forest-text sm:max-w-[280px]">
                  {feed?.title ?? activeCatalog.name}
                </span>
              </div>

              <form
                onSubmit={handleSearchSubmit}
                className="flex w-full items-center gap-1.5 sm:w-auto"
              >
                <div className="relative flex-1 sm:w-56">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-forest-dim" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      canServerSearch
                        ? 'Search catalog (Enter)…'
                        : 'Filter visible entries…'
                    }
                    className="w-full rounded-lg border border-forest-border bg-forest-bg py-1.5 pl-8 pr-2.5 text-xs text-forest-text placeholder:text-forest-dim outline-none focus:border-forest-accent"
                  />
                </div>
                {canServerSearch && (
                  <button
                    type="submit"
                    disabled={loading || !searchQuery.trim()}
                    className="rounded-lg bg-forest-accent px-3 py-1.5 text-xs font-medium text-forest-on-accent hover:bg-forest-accent-hover disabled:opacity-40"
                  >
                    Search
                  </button>
                )}
              </form>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {loading ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-forest-muted">
                  <Loader2 className="h-6 w-6 animate-spin text-forest-accent" />
                  <span>Loading catalog feed…</span>
                </div>
              ) : error ? (
                <div className="mx-auto max-w-lg rounded-xl border border-status-warn-border bg-status-warn-bg p-5 text-sm text-status-warn">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-status-warn" />
                    <div className="space-y-2">
                      <h3 className="font-semibold text-status-warn">
                        {error.isCorsOrNetwork
                          ? 'Catalog blocked by browser CORS or offline'
                          : 'Could not load catalog'}
                      </h3>
                      <p className="text-xs leading-relaxed text-status-warn">
                        {error.message}
                      </p>
                      {error.isCorsOrNetwork && (
                        <p className="text-xs leading-relaxed text-forest-muted">
                          Try <strong>Project Gutenberg (Gutendex)</strong> for
                          direct browser access, download this feed file and use{' '}
                          <strong>Load Local Feed (.xml / .json)</strong>, or
                          open the catalog directly in a new tab.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <a
                          href={error.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-forest-border bg-forest-surface px-3 py-1.5 text-xs font-medium text-forest-text hover:bg-forest-elevated"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Open Catalog URL
                        </a>
                        <button
                          type="button"
                          onClick={() => localFeedInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-forest-accent/40 bg-forest-accent/10 px-3 py-1.5 text-xs font-medium text-forest-text hover:bg-forest-accent/20"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                          Load Local Feed
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : feed ? (
                <div className="space-y-4">
                  {feed.navigation.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {feed.navigation.map((nav) => (
                        <button
                          key={`${nav.title}-${nav.href}`}
                          type="button"
                          onClick={() =>
                            void loadFeedUrl(nav.href, activeCatalog.kind, {
                              pushHistory: true,
                            })
                          }
                          className="rounded-full border border-forest-border bg-forest-bg/70 px-3 py-1 text-xs font-medium text-forest-text transition-colors hover:border-forest-accent/60 hover:bg-forest-accent/10"
                        >
                          {nav.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {filteredEntries.length === 0 ? (
                    <p className="py-10 text-center text-sm text-forest-muted">
                      {feed.entries.length === 0 && feed.navigation.length > 0
                        ? 'Choose a collection above to browse books.'
                        : 'No matching books found in this feed page.'}
                    </p>
                  ) : (
                    <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                      {filteredEntries.map((entry) => {
                        const action = entryStates[entry.id]
                        const primaryLink = entry.acquisitionLinks[0]
                        return (
                          <li
                            key={entry.id}
                            className="flex gap-3 rounded-xl border border-forest-border bg-forest-bg/60 p-3"
                          >
                            <SafeEntryCover
                              entry={entry}
                              thumbUrl={thumbMap[entry.id]}
                            />
                            <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                              <div>
                                <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-forest-text">
                                  {entry.title}
                                </h3>
                                <p className="mt-0.5 truncate text-[11px] text-forest-muted">
                                  {entry.authors.join(', ')}
                                </p>
                                {entry.summary && (
                                  <p className="mt-1 line-clamp-2 text-[11px] text-forest-dim">
                                    {entry.summary}
                                  </p>
                                )}
                                {entry.categories.length > 0 && (
                                  <div className="mt-1.5 flex flex-wrap gap-1">
                                    {entry.categories.slice(0, 2).map((cat) => (
                                      <span
                                        key={cat}
                                        className="rounded bg-forest-elevated px-1.5 py-0.5 text-[10px] text-forest-muted"
                                      >
                                        {cat}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5">
                                {action?.status === 'imported' ? (
                                  <>
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-status-ok">
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                      Imported
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose()
                                        onOpenBook(action.book)
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md bg-forest-accent px-2.5 py-1 text-[11px] font-medium text-forest-on-accent hover:bg-forest-accent-hover"
                                    >
                                      <BookOpen className="h-3 w-3" />
                                      Open Book
                                    </button>
                                  </>
                                ) : action?.status === 'downloading' ? (
                                  <span className="inline-flex items-center gap-1.5 text-[11px] text-forest-accent-hover">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    Downloading &amp; scanning…
                                  </span>
                                ) : (
                                  <>
                                    {primaryLink && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void handleImportEntry(
                                            entry,
                                            primaryLink,
                                          )
                                        }
                                        className="rounded-md bg-forest-accent px-2.5 py-1 text-[11px] font-semibold text-forest-on-accent hover:bg-forest-accent-hover"
                                      >
                                        Import {primaryLink.formatLabel}
                                      </button>
                                    )}
                                    {entry.acquisitionLinks
                                      .slice(1, 3)
                                      .map((alt) => (
                                        <button
                                          key={alt.href}
                                          type="button"
                                          onClick={() =>
                                            void handleImportEntry(entry, alt)
                                          }
                                          className="rounded-md border border-forest-border bg-forest-surface px-2 py-1 text-[11px] text-forest-muted hover:border-forest-accent/50 hover:text-forest-text"
                                        >
                                          {alt.formatLabel}
                                        </button>
                                      ))}
                                    {action?.status === 'duplicate' && (
                                      <span className="text-[11px] text-forest-muted">
                                        {action.message}
                                      </span>
                                    )}
                                    {action?.status === 'error' && (
                                      <span className="text-[11px] text-status-warn">
                                        {action.message}
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            {feed && (feed.prevUrl || feed.nextUrl) && (
              <div className="flex shrink-0 items-center justify-between border-t border-forest-border bg-forest-bg/60 px-4 py-2 text-xs">
                <button
                  type="button"
                  disabled={!feed.prevUrl || loading}
                  onClick={() => {
                    if (feed.prevUrl) {
                      void loadFeedUrl(feed.prevUrl, activeCatalog.kind, {
                        pushHistory: true,
                      })
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-forest-border bg-forest-surface px-2.5 py-1 text-forest-text hover:bg-forest-elevated disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </button>
                <span className="tabular-nums text-forest-muted">
                  {feed.totalResults !== undefined
                    ? `${feed.totalResults.toLocaleString()} results`
                    : `${feed.entries.length} entries`}
                </span>
                <button
                  type="button"
                  disabled={!feed.nextUrl || loading}
                  onClick={() => {
                    if (feed.nextUrl) {
                      void loadFeedUrl(feed.nextUrl, activeCatalog.kind, {
                        pushHistory: true,
                      })
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-forest-border bg-forest-surface px-2.5 py-1 text-forest-text hover:bg-forest-elevated disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
