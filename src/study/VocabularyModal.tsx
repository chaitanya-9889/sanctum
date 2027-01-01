import {
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  GraduationCap,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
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
  deleteVocabularyCard,
  listVocabularyCards,
  saveVocabularyCard,
} from '../storage/db'
import type { Sm2Rating, VocabularyCardRecord } from '../types/study'
import {
  clearCustomDictionary,
  getBuiltinDictionaryCount,
  getDictionaryOfflineStatus,
  importLocalDictionary,
  loadCustomDictionary,
  lookupOfflineWordAsync,
  normalizeWord,
  preloadFullOfflineDictionary,
  type CustomDictionaryMap,
  type DictionaryOfflineStatus,
  type DictionaryPreloadProgress,
  type RichDictionaryLookup,
} from './offlineDictionary'
import {
  computeVocabDeckStats,
  createNewVocabularyCard,
  formatIntervalDays,
  getDueVocabularyCards,
  isCardMastered,
  previewNextIntervals,
  reviewVocabularyCard,
} from './sm2'

interface VocabularyModalProps {
  onDeckChanged: () => void
  onClose: () => void
}

type ModalTab = 'review' | 'bank'
type BankFilter = 'all' | 'due' | 'learning' | 'mastered'

const RATING_BUTTONS: ReadonlyArray<{
  rating: Sm2Rating
  label: string
  keyHint: string
  style: string
}> = [
  {
    rating: 0,
    label: 'Again',
    keyHint: '1',
    style:
      'border-status-danger-border bg-status-danger-bg text-status-danger hover:opacity-90',
  },
  {
    rating: 1,
    label: 'Hard',
    keyHint: '2',
    style:
      'border-status-warn-border bg-status-warn-bg text-status-warn hover:opacity-90',
  },
  {
    rating: 2,
    label: 'Good',
    keyHint: '3',
    style:
      'border-forest-accent/40 bg-forest-accent/15 text-forest-text hover:bg-forest-accent/25',
  },
  {
    rating: 3,
    label: 'Easy',
    keyHint: '4',
    style:
      'border-status-ok-border bg-status-ok-bg text-status-ok hover:opacity-90',
  },
]

function csvSafeCell(raw: string): string {
  const cleaned = sanitizeText(raw).replace(/\r?\n/g, ' ')
  // Guard against spreadsheet formula injection (CSV/CWE-1236).
  const neutralized = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned
  return `"${neutralized.replace(/"/g, '""')}"`
}

function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  URL.revokeObjectURL(url)
}

export function VocabularyModal({
  onDeckChanged,
  onClose,
}: VocabularyModalProps) {
  const [tab, setTab] = useState<ModalTab>('review')
  const [cards, setCards] = useState<VocabularyCardRecord[]>([])
  const [customDict, setCustomDict] = useState<CustomDictionaryMap>({})
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [showAnswer, setShowAnswer] = useState(false)
  const [sessionReviewed, setSessionReviewed] = useState(0)
  const [bankFilter, setBankFilter] = useState<BankFilter>('all')
  const [query, setQuery] = useState('')
  const [showAddForm, setShowAddForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [wordDraft, setWordDraft] = useState('')
  const [posDraft, setPosDraft] = useState('')
  const [defDraft, setDefDraft] = useState('')
  const [contextDraft, setContextDraft] = useState('')
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [dictError, setDictError] = useState<string | null>(null)
  const [dictStatus, setDictStatus] = useState<DictionaryOfflineStatus | null>(
    null,
  )
  const [preloading, setPreloading] = useState(false)
  const [preloadProgress, setPreloadProgress] =
    useState<DictionaryPreloadProgress | null>(null)
  const [lookupPreview, setLookupPreview] =
    useState<RichDictionaryLookup | null>(null)

  const dictInputRef = useRef<HTMLInputElement | null>(null)
  const preloadAbortRef = useRef<AbortController | null>(null)
  const lookupGenRef = useRef(0)
  const lookupTimerRef = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const [loadedCards, loadedDict, offlineStatus] = await Promise.all([
        listVocabularyCards().catch(() => []),
        loadCustomDictionary().catch(() => ({})),
        getDictionaryOfflineStatus().catch(() => null),
      ])
      if (cancelled) return
      setCards(loadedCards)
      setCustomDict(loadedDict)
      setDictStatus(offlineStatus)
    }
    void load()
    return () => {
      cancelled = true
      preloadAbortRef.current?.abort()
      if (lookupTimerRef.current !== null) {
        window.clearTimeout(lookupTimerRef.current)
      }
    }
  }, [])

  const stats = useMemo(
    () => computeVocabDeckStats(cards, nowMs),
    [cards, nowMs],
  )
  const dueQueue = useMemo(
    () => getDueVocabularyCards(cards, nowMs),
    [cards, nowMs],
  )
  const currentCard = dueQueue[0] ?? null
  const currentPreviews = useMemo(
    () => (currentCard ? previewNextIntervals(currentCard) : null),
    [currentCard],
  )

  const handleRate = useCallback(
    async (rating: Sm2Rating) => {
      if (!currentCard) return
      const reviewTime = Date.now()
      const updated = reviewVocabularyCard(currentCard, rating, reviewTime)
      await saveVocabularyCard(updated)
      setCards((prev) =>
        prev.map((card) => (card.id === updated.id ? updated : card)),
      )
      setNowMs(reviewTime)
      setShowAnswer(false)
      setSessionReviewed((count) => count + 1)
      onDeckChanged()
    },
    [currentCard, onDeckChanged],
  )

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
        return
      }
      const target = event.target as HTMLElement | null
      const tag = target?.tagName.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
      if (tab !== 'review' || !currentCard) return

      if (event.code === 'Space') {
        event.preventDefault()
        setShowAnswer((open) => !open)
      } else if (showAnswer) {
        if (event.key === '1') void handleRate(0)
        else if (event.key === '2') void handleRate(1)
        else if (event.key === '3') void handleRate(2)
        else if (event.key === '4') void handleRate(3)
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [currentCard, handleRate, onClose, showAnswer, tab])

  const handleLookupWord = (raw: string) => {
    setWordDraft(raw)
    if (lookupTimerRef.current !== null) {
      window.clearTimeout(lookupTimerRef.current)
    }
    const gen = lookupGenRef.current + 1
    lookupGenRef.current = gen
    if (!raw.trim()) {
      setLookupPreview(null)
      return
    }
    lookupTimerRef.current = window.setTimeout(() => {
      lookupTimerRef.current = null
      void lookupOfflineWordAsync(raw, customDict).then((hit) => {
        if (lookupGenRef.current !== gen) return
        setLookupPreview(hit)
        if (hit && hit.senses[0] && !defDraft.trim()) {
          setPosDraft(hit.senses[0].partOfSpeech)
          setDefDraft(hit.senses[0].definition)
        }
      })
    }, 180)
  }

  const handleDownloadFullDictionary = async () => {
    if (preloading) return
    setDictError(null)
    const controller = new AbortController()
    preloadAbortRef.current = controller
    setPreloading(true)
    setPreloadProgress(null)
    try {
      await preloadFullOfflineDictionary(
        (progress) => {
          setPreloadProgress(progress)
        },
        controller.signal,
      )
      const nextStatus = await getDictionaryOfflineStatus()
      setDictStatus(nextStatus)
      setStatusMessage(
        `Offline dictionary ready: ${nextStatus.cachedShards} / ${nextStatus.totalShards} shards cached.`,
      )
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        const nextStatus = await getDictionaryOfflineStatus().catch(() => null)
        if (nextStatus) setDictStatus(nextStatus)
        setStatusMessage('Dictionary download paused.')
      } else {
        setDictError(
          err instanceof Error
            ? err.message
            : 'Unable to download offline dictionary shards.',
        )
      }
    } finally {
      if (preloadAbortRef.current === controller) {
        preloadAbortRef.current = null
      }
      setPreloading(false)
      setPreloadProgress(null)
    }
  }

  const resetDraft = () => {
    lookupGenRef.current += 1
    if (lookupTimerRef.current !== null) {
      window.clearTimeout(lookupTimerRef.current)
      lookupTimerRef.current = null
    }
    setLookupPreview(null)
    setWordDraft('')
    setPosDraft('')
    setDefDraft('')
    setContextDraft('')
    setEditingId(null)
    setShowAddForm(false)
  }

  const handleSaveCard = async (event: FormEvent) => {
    event.preventDefault()
    const cleanWord = sanitizeText(wordDraft).trim()
    const cleanDef = sanitizeText(defDraft).trim()
    if (!cleanWord || !cleanDef) return

    const now = Date.now()
    const normalized = normalizeWord(cleanWord)
    const existing = editingId
      ? cards.find((c) => c.id === editingId)
      : cards.find((c) => c.normalizedWord === normalized)

    const saved: VocabularyCardRecord = existing
      ? {
          ...existing,
          word: cleanWord,
          normalizedWord: normalized,
          partOfSpeech: sanitizeText(posDraft).trim() || undefined,
          definition: cleanDef,
          contextSentence: sanitizeText(contextDraft).trim() || undefined,
          updatedAt: now,
        }
      : createNewVocabularyCard(
          {
            word: cleanWord,
            normalizedWord: normalized,
            partOfSpeech: sanitizeText(posDraft).trim() || undefined,
            definition: cleanDef,
            contextSentence: sanitizeText(contextDraft).trim() || undefined,
          },
          now,
        )

    await saveVocabularyCard(saved)
    setCards((prev) =>
      existing
        ? prev.map((c) => (c.id === saved.id ? saved : c))
        : [saved, ...prev],
    )
    setNowMs(now)
    resetDraft()
    setStatusMessage(existing ? `Updated "${cleanWord}".` : `Added "${cleanWord}".`)
    onDeckChanged()
  }

  const handleEditCard = (card: VocabularyCardRecord) => {
    setEditingId(card.id)
    setWordDraft(card.word)
    setPosDraft(card.partOfSpeech ?? '')
    setDefDraft(card.definition)
    setContextDraft(card.contextSentence ?? '')
    setShowAddForm(true)
    setTab('bank')
  }

  const handleDeleteCard = async (id: string) => {
    await deleteVocabularyCard(id)
    setCards((prev) => prev.filter((c) => c.id !== id))
    onDeckChanged()
  }

  const handleImportDictFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setDictError(null)
    try {
      const count = await importLocalDictionary(file)
      const reloaded = await loadCustomDictionary()
      setCustomDict(reloaded)
      setStatusMessage(`Loaded ${count.toLocaleString()} custom dictionary entries.`)
    } catch (err: unknown) {
      setDictError(
        err instanceof Error ? err.message : 'Failed to load dictionary JSON.',
      )
    }
  }

  const handleClearCustomDict = async () => {
    await clearCustomDictionary()
    setCustomDict({})
    setStatusMessage('Cleared custom dictionary pack.')
  }

  const handleExportCsv = () => {
    const header = [
      'Word',
      'Part of Speech',
      'Definition',
      'Context',
      'Book',
      'Repetitions',
      'Interval (days)',
      'Ease Factor',
    ].join(',')
    const rows = cards.map((card) =>
      [
        csvSafeCell(card.word),
        csvSafeCell(card.partOfSpeech ?? ''),
        csvSafeCell(card.definition),
        csvSafeCell(card.contextSentence ?? ''),
        csvSafeCell(card.bookTitle ?? ''),
        String(card.repetitions),
        String(card.intervalDays),
        card.easeFactor.toFixed(2),
      ].join(','),
    )
    const stamp = new Date().toISOString().slice(0, 10)
    downloadTextFile(
      `sanctum-vocabulary-${stamp}.csv`,
      [header, ...rows].join('\n'),
      'text/csv;charset=utf-8',
    )
  }

  const handleExportMarkdown = () => {
    const stamp = new Date().toISOString().slice(0, 10)
    const lines = [
      '# Sanctum Vocabulary Deck',
      '',
      `Exported: ${stamp} · Cards: ${cards.length}`,
      '',
    ]
    for (const card of cards) {
      lines.push(
        `## ${sanitizeText(card.word)}${card.partOfSpeech ? ` _(${sanitizeText(card.partOfSpeech)})_` : ''}`,
      )
      lines.push('')
      lines.push(sanitizeText(card.definition))
      if (card.contextSentence) {
        lines.push('')
        lines.push(`> ${sanitizeText(card.contextSentence)}`)
      }
      if (card.bookTitle) {
        lines.push('')
        lines.push(`Source: *${sanitizeText(card.bookTitle)}*`)
      }
      lines.push('')
    }
    downloadTextFile(
      `sanctum-vocabulary-${stamp}.md`,
      lines.join('\n'),
      'text/markdown;charset=utf-8',
    )
  }

  const filteredCards = useMemo(() => {
    const q = query.trim().toLowerCase()
    return cards.filter((card) => {
      if (bankFilter === 'due' && card.nextReviewAt > nowMs) return false
      if (bankFilter === 'mastered' && !isCardMastered(card)) return false
      if (bankFilter === 'learning' && isCardMastered(card)) return false
      if (!q) return true
      return (
        card.word.toLowerCase().includes(q) ||
        card.definition.toLowerCase().includes(q) ||
        (card.bookTitle?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [bankFilter, cards, nowMs, query])

  const customDictCount = Object.keys(customDict).length
  const totalDueInRun = dueQueue.length + sessionReviewed

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-bg/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Vocabulary Builder and SM-2 Flashcards"
    >
      <div className="flex h-[min(88vh,740px)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-forest-border/80 bg-forest-surface shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-forest-border bg-forest-bg/80 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="h-5 w-5 text-forest-accent" />
            <div>
              <h2 className="text-sm font-semibold text-forest-text">
                Vocabulary &amp; SM-2 Study
              </h2>
              <p className="text-[11px] text-forest-muted">
                {stats.dueNow} due · {stats.learning} learning · {stats.mastered}{' '}
                mastered · {getBuiltinDictionaryCount() + customDictCount} offline terms
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close study modal"
            className="rounded-lg p-1.5 text-forest-muted hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1 border-b border-forest-border bg-forest-bg/40 px-5 pt-2">
          <button
            type="button"
            onClick={() => setTab('review')}
            className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
              tab === 'review'
                ? 'border-forest-accent text-forest-text'
                : 'border-transparent text-forest-muted hover:text-forest-text'
            }`}
          >
            Review Queue ({stats.dueNow})
          </button>
          <button
            type="button"
            onClick={() => setTab('bank')}
            className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
              tab === 'bank'
                ? 'border-forest-accent text-forest-text'
                : 'border-transparent text-forest-muted hover:text-forest-text'
            }`}
          >
            Word Bank ({stats.total})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {statusMessage && (
            <div className="mb-3 flex items-center justify-between rounded-lg border border-status-ok-border bg-status-ok-bg px-3 py-2 text-xs text-status-ok">
              <span>{statusMessage}</span>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                className="text-status-ok hover:opacity-80"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {dictError && (
            <div className="mb-3 flex items-center justify-between rounded-lg border border-status-danger-border bg-status-danger-bg px-3 py-2 text-xs text-status-danger">
              <span>{dictError}</span>
              <button
                type="button"
                onClick={() => setDictError(null)}
                className="text-status-danger hover:opacity-80"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {tab === 'review' ? (
            currentCard && currentPreviews ? (
              <div className="mx-auto flex h-full max-w-xl flex-col justify-between gap-4">
                <div className="flex items-center justify-between text-xs text-forest-muted">
                  <span className="tabular-nums">
                    Card {sessionReviewed + 1} of {totalDueInRun} due
                  </span>
                  <span>
                    Ease {currentCard.easeFactor.toFixed(2)} · Reps{' '}
                    {currentCard.repetitions}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAnswer((open) => !open)}
                  className="flex min-h-[260px] w-full flex-col items-center justify-center rounded-2xl border border-forest-border bg-forest-bg/70 p-8 text-center shadow-inner transition-colors hover:border-forest-accent/50"
                >
                  <span className="text-[10px] font-semibold uppercase tracking-widest text-forest-accent">
                    {showAnswer ? 'Definition' : 'Recall'}
                  </span>
                  <h3 className="mt-3 text-3xl font-bold tracking-tight text-forest-text">
                    {currentCard.word}
                  </h3>
                  {currentCard.bookTitle && (
                    <p className="mt-2 inline-flex items-center gap-1 text-xs text-forest-muted">
                      <BookOpen className="h-3.5 w-3.5 text-forest-dim" />
                      {currentCard.bookTitle}
                    </p>
                  )}
                  {currentCard.contextSentence && (
                    <blockquote className="mt-4 max-w-md border-l-2 border-forest-accent/40 pl-3 text-left text-xs italic leading-relaxed text-forest-muted">
                      “{currentCard.contextSentence}”
                    </blockquote>
                  )}

                  {showAnswer ? (
                    <div className="mt-6 w-full max-w-md border-t border-forest-border pt-5">
                      {currentCard.partOfSpeech && (
                        <span className="rounded bg-forest-elevated px-2 py-0.5 font-mono text-[11px] text-forest-accent-hover">
                          {currentCard.partOfSpeech}
                        </span>
                      )}
                      <p className="mt-2.5 text-sm leading-relaxed text-forest-text">
                        {currentCard.definition}
                      </p>
                    </div>
                  ) : (
                    <span className="mt-8 text-xs text-forest-dim">
                      Click card or press <kbd className="rounded border border-forest-border bg-forest-surface px-1.5 py-0.5 text-[10px] text-forest-muted">Space</kbd> to show answer
                    </span>
                  )}
                </button>

                {showAnswer ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {RATING_BUTTONS.map((btn) => (
                      <button
                        key={btn.rating}
                        type="button"
                        onClick={() => void handleRate(btn.rating)}
                        className={`flex flex-col items-center rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${btn.style}`}
                      >
                        <span>
                          {btn.label} [{btn.keyHint}]
                        </span>
                        <span className="mt-0.5 text-[10px] font-normal tabular-nums opacity-85">
                          {currentPreviews[btn.rating]}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAnswer(true)}
                    className="w-full rounded-xl bg-forest-accent py-3 text-sm font-semibold text-forest-on-accent transition-colors hover:bg-forest-accent-hover"
                  >
                    Show Answer
                  </button>
                )}
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <CheckCircle2 className="h-10 w-10 text-status-ok" />
                <h3 className="mt-3 text-base font-semibold text-forest-text">
                  All caught up!
                </h3>
                <p className="mt-1.5 max-w-sm text-xs text-forest-muted">
                  {stats.total === 0
                    ? 'Select a word while reading and click “Define”, or add flashcards manually in the Word Bank.'
                    : `You have reviewed every due card. ${stats.total} total cards are scheduled with SM-2 intervals.`}
                </p>
                <div className="mt-5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTab('bank')
                      setShowAddForm(true)
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-forest-accent px-3.5 py-2 text-xs font-semibold text-forest-on-accent hover:bg-forest-accent-hover"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Word
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('bank')}
                    className="rounded-lg border border-forest-border bg-forest-surface px-3.5 py-2 text-xs font-medium text-forest-text hover:bg-forest-elevated"
                  >
                    Open Word Bank
                  </button>
                </div>
              </div>
            )
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest-border bg-forest-bg/70 p-3.5 text-xs">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-forest-text">
                      <Database className="h-3.5 w-3.5 text-forest-accent" />
                      Offline Dictionary
                    </span>
                    {dictStatus?.isFullyCached ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-status-ok-border bg-status-ok-bg px-2 py-0.5 text-[10px] font-semibold text-status-ok">
                        <CheckCircle2 className="h-3 w-3" />
                        100% Offline Ready
                      </span>
                    ) : dictStatus?.available ? (
                      <span className="rounded-full border border-forest-accent/30 bg-forest-accent/10 px-2 py-0.5 text-[10px] font-medium tabular-nums text-forest-text">
                        Cached {dictStatus.cachedShards} / {dictStatus.totalShards} shards
                      </span>
                    ) : (
                      <span className="rounded-full border border-forest-border bg-forest-surface px-2 py-0.5 text-[10px] text-forest-muted">
                        Starter pack ({getBuiltinDictionaryCount()} terms)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-forest-muted">
                    {dictStatus?.available
                      ? `English Wiktionary · ${dictStatus.totalWords.toLocaleString()} entries · ${dictStatus.license} (via Kaikki.org)`
                      : 'Sharded Wiktionary pack not deployed yet (run npm run build:dict) — starter + custom JSON packs active.'}
                  </p>
                  {preloading && preloadProgress && (
                    <div className="max-w-sm space-y-1 pt-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-forest-elevated">
                        <div
                          className="h-full rounded-full bg-forest-accent-hover transition-[width] duration-150"
                          style={{
                            width: `${
                              preloadProgress.totalShards > 0
                                ? Math.min(
                                    100,
                                    Math.round(
                                      (preloadProgress.loadedShards /
                                        preloadProgress.totalShards) *
                                        100,
                                    ),
                                  )
                                : 0
                            }%`,
                          }}
                        />
                      </div>
                      <p className="text-[10px] tabular-nums text-forest-accent-hover">
                        Caching {preloadProgress.loadedShards} /{' '}
                        {preloadProgress.totalShards} shards (
                        {(preloadProgress.loadedBytes / (1024 * 1024)).toFixed(1)}{' '}
                        / {(preloadProgress.totalBytes / (1024 * 1024)).toFixed(1)}{' '}
                        MB)
                      </p>
                    </div>
                  )}
                </div>

                {dictStatus?.available && !dictStatus.isFullyCached && (
                  <div className="flex shrink-0 items-center gap-2">
                    {preloading ? (
                      <button
                        type="button"
                        onClick={() => preloadAbortRef.current?.abort()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-status-warn-border bg-status-warn-bg px-3 py-1.5 text-xs font-medium text-status-warn hover:opacity-90"
                      >
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleDownloadFullDictionary()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-forest-accent px-3 py-1.5 text-xs font-semibold text-forest-on-accent hover:bg-forest-accent-hover"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Full Offline Dictionary (~
                        {Math.max(
                          1,
                          Math.round(dictStatus.totalBytes / (1024 * 1024)),
                        )}{' '}
                        MB)
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-forest-dim" />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search words…"
                      className="w-48 rounded-lg border border-forest-border bg-forest-bg py-1.5 pl-8 pr-2.5 text-xs text-forest-text outline-none focus:border-forest-accent"
                    />
                  </div>
                  <select
                    aria-label="Filter vocabulary"
                    value={bankFilter}
                    onChange={(e) => setBankFilter(e.target.value as BankFilter)}
                    className="rounded-lg border border-forest-border bg-forest-bg px-2.5 py-1.5 text-xs text-forest-text outline-none focus:border-forest-accent"
                  >
                    <option value="all">All ({stats.total})</option>
                    <option value="due">Due ({stats.dueNow})</option>
                    <option value="learning">Learning ({stats.learning})</option>
                    <option value="mastered">Mastered ({stats.mastered})</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={dictInputRef}
                    type="file"
                    accept=".json"
                    onChange={(e) => void handleImportDictFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => dictInputRef.current?.click()}
                    title="Import a local JSON dictionary pack stored offline in IndexedDB"
                    className="inline-flex items-center gap-1 rounded-lg border border-forest-border bg-forest-bg px-2.5 py-1.5 text-xs text-forest-text hover:border-forest-accent/50"
                  >
                    <Upload className="h-3.5 w-3.5 text-forest-accent" />
                    Load Dictionary (.json)
                  </button>
                  {customDictCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleClearCustomDict()}
                      title={`Clear ${customDictCount} custom dictionary entries`}
                      className="inline-flex items-center gap-1 rounded-lg border border-forest-border bg-forest-bg px-2 py-1.5 text-xs text-forest-muted hover:text-status-warn"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset ({customDictCount})
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={cards.length === 0}
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1 rounded-lg border border-forest-border bg-forest-bg px-2.5 py-1.5 text-xs text-forest-text hover:bg-forest-elevated disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    disabled={cards.length === 0}
                    onClick={handleExportMarkdown}
                    className="inline-flex items-center gap-1 rounded-lg border border-forest-border bg-forest-bg px-2.5 py-1.5 text-xs text-forest-text hover:bg-forest-elevated disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetDraft()
                      setShowAddForm(true)
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-forest-accent px-3 py-1.5 text-xs font-semibold text-forest-on-accent hover:bg-forest-accent-hover"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Word
                  </button>
                </div>
              </div>

              {showAddForm && (
                <form
                  onSubmit={(e) => void handleSaveCard(e)}
                  className="space-y-2.5 rounded-xl border border-forest-accent/40 bg-forest-bg/70 p-4 text-xs"
                >
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label className="sm:col-span-2">
                      <span className="mb-1 block text-forest-muted">Word</span>
                      <input
                        type="text"
                        required
                        value={wordDraft}
                        onChange={(e) => handleLookupWord(e.target.value)}
                        placeholder="e.g. stochastic"
                        className="w-full rounded-lg border border-forest-border bg-forest-surface px-2.5 py-1.5 text-forest-text outline-none focus:border-forest-accent"
                      />
                    </label>
                    <label>
                      <span className="mb-1 block text-forest-muted">
                        Part of Speech
                      </span>
                      <input
                        type="text"
                        value={posDraft}
                        onChange={(e) => setPosDraft(e.target.value)}
                        placeholder="n., v., adj."
                        className="w-full rounded-lg border border-forest-border bg-forest-surface px-2.5 py-1.5 text-forest-text outline-none focus:border-forest-accent"
                      />
                    </label>
                  </div>
                  {lookupPreview && (
                    <div className="space-y-1.5 rounded-lg border border-forest-border bg-forest-surface/70 p-2.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="font-semibold text-status-ok">
                          {lookupPreview.source === 'wiktionary'
                            ? 'Wiktionary Offline'
                            : lookupPreview.source === 'custom'
                              ? 'Custom Pack'
                              : 'Starter'}
                        </span>
                        {lookupPreview.ipa && (
                          <span className="rounded bg-forest-elevated px-1.5 py-0.5 font-mono text-forest-accent-hover">
                            {lookupPreview.ipa}
                          </span>
                        )}
                        {lookupPreview.inflectionNote && (
                          <span className="italic text-forest-muted">
                            {lookupPreview.inflectionNote}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {lookupPreview.senses.map((sense, idx) => (
                          <button
                            key={`${sense.partOfSpeech}-${idx}`}
                            type="button"
                            onClick={() => {
                              setPosDraft(sense.partOfSpeech)
                              setDefDraft(sense.definition)
                            }}
                            className="max-w-full truncate rounded border border-forest-border bg-forest-bg px-2 py-0.5 text-left text-[11px] text-forest-text hover:border-status-ok-border hover:text-status-ok"
                          >
                            {sense.partOfSpeech && (
                              <span className="mr-1 font-mono text-[10px] text-forest-accent-hover">
                                {sense.partOfSpeech}
                              </span>
                            )}
                            {sense.definition}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <label className="block">
                    <span className="mb-1 block text-forest-muted">Definition</span>
                    <textarea
                      required
                      rows={2}
                      value={defDraft}
                      onChange={(e) => setDefDraft(e.target.value)}
                      placeholder="Concise definition…"
                      className="w-full rounded-lg border border-forest-border bg-forest-surface px-2.5 py-1.5 text-forest-text outline-none focus:border-forest-accent"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-forest-muted">
                      Context Sentence (optional)
                    </span>
                    <input
                      type="text"
                      value={contextDraft}
                      onChange={(e) => setContextDraft(e.target.value)}
                      placeholder="Sentence where the word appeared…"
                      className="w-full rounded-lg border border-forest-border bg-forest-surface px-2.5 py-1.5 text-forest-text outline-none focus:border-forest-accent"
                    />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={resetDraft}
                      className="rounded-lg border border-forest-border px-3 py-1.5 text-forest-muted hover:bg-forest-elevated"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-forest-accent px-3.5 py-1.5 font-semibold text-forest-on-accent hover:bg-forest-accent-hover"
                    >
                      {editingId ? 'Update Card' : 'Save Card'}
                    </button>
                  </div>
                </form>
              )}

              {filteredCards.length === 0 ? (
                <p className="py-10 text-center text-sm text-forest-muted">
                  No vocabulary cards match this view.
                </p>
              ) : (
                <ul className="space-y-2">
                  {filteredCards.map((card) => {
                    const due = card.nextReviewAt <= nowMs
                    const mastered = isCardMastered(card)
                    return (
                      <li
                        key={card.id}
                        className="rounded-xl border border-forest-border bg-forest-bg/60 p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-forest-text">
                                {card.word}
                              </span>
                              {card.partOfSpeech && (
                                <span className="rounded bg-forest-elevated px-1.5 py-0.5 font-mono text-[10px] text-forest-accent-hover">
                                  {card.partOfSpeech}
                                </span>
                              )}
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                  due
                                    ? 'border-status-warn-border bg-status-warn-bg text-status-warn'
                                    : mastered
                                      ? 'border-status-ok-border bg-status-ok-bg text-status-ok'
                                      : 'border-forest-accent/30 bg-forest-accent/10 text-forest-text'
                                }`}
                              >
                                {due
                                  ? 'Due now'
                                  : `Next: ${formatIntervalDays(card.intervalDays)}`}
                              </span>
                            </div>
                            <p className="leading-relaxed text-forest-muted">
                              {card.definition}
                            </p>
                            {card.contextSentence && (
                              <p className="italic text-forest-muted">
                                “{card.contextSentence}”
                              </p>
                            )}
                            {card.bookTitle && (
                              <p className="text-[11px] text-forest-dim">
                                From {card.bookTitle}
                              </p>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditCard(card)}
                              aria-label={`Edit ${card.word}`}
                              className="rounded p-1 text-forest-muted hover:bg-forest-elevated hover:text-forest-accent-hover"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteCard(card.id)}
                              aria-label={`Delete ${card.word}`}
                              className="rounded p-1 text-forest-dim hover:bg-status-danger-bg hover:text-status-danger"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
