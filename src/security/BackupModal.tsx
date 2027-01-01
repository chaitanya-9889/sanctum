import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  BackupDecryptionError,
  createEncryptedBackup,
  restoreEncryptedBackup,
  type BackupExportStats,
  type BackupRestoreSummary,
  type BackupScope,
  type RestoreMode,
} from './encryptedBackup'

export interface BackupModalProps {
  onRestored: () => Promise<void>
  onClose: () => void
}

function estimatePassphraseStrength(pass: string): {
  label: string
  score: number
  barClass: string
} {
  if (!pass) return { label: '', score: 0, barClass: 'bg-forest-border' }
  let score = 0
  if (pass.length >= 8) score += 1
  if (pass.length >= 12) score += 1
  if (/[a-z]/.test(pass) && /[A-Z]/.test(pass)) score += 1
  if (/\d/.test(pass) || /[^a-zA-Z0-9]/.test(pass)) score += 1
  if (score <= 1) return { label: 'Weak', score: 25, barClass: 'bg-rose-500' }
  if (score === 2) return { label: 'Fair', score: 50, barClass: 'bg-amber-400' }
  if (score === 3) return { label: 'Strong', score: 75, barClass: 'bg-forest-accent-hover' }
  return { label: 'Very strong', score: 100, barClass: 'bg-emerald-400' }
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 0)
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(1)} KB`
  return `${(kb / 1024).toFixed(2)} MB`
}

export function BackupModal({ onRestored, onClose }: BackupModalProps) {
  const [tab, setTab] = useState<'export' | 'restore'>('export')

  // Export state
  const [scope, setScope] = useState<BackupScope>('metadata-and-notes')
  const [exportPass, setExportPass] = useState('')
  const [confirmPass, setConfirmPass] = useState('')
  const [showExportPass, setShowExportPass] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState('')
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportStats, setExportStats] = useState<BackupExportStats | null>(null)

  // Restore state
  const [restoreFile, setRestoreFile] = useState<File | null>(null)
  const [restorePass, setRestorePass] = useState('')
  const [showRestorePass, setShowRestorePass] = useState(false)
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge')
  const [restoring, setRestoring] = useState(false)
  const [restoreProgress, setRestoreProgress] = useState('')
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [restoreSummary, setRestoreSummary] =
    useState<BackupRestoreSummary | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [onClose])

  const strength = estimatePassphraseStrength(exportPass)
  const canExport =
    exportPass.length >= 8 && exportPass === confirmPass && !exporting

  const handleExport = async () => {
    if (!canExport) return
    setExporting(true)
    setExportError(null)
    setExportStats(null)
    try {
      const result = await createEncryptedBackup(exportPass, {
        scope,
        includeBinaries: scope === 'full',
        onProgress: setExportProgress,
      })
      triggerDownload(result.blob, result.filename)
      setExportStats(result.stats)
      setExportPass('')
      setConfirmPass('')
    } catch (err: unknown) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Failed to create encrypted backup.',
      )
    } finally {
      setExporting(false)
      setExportProgress('')
    }
  }

  const handleRestoreFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    event.target.value = ''
    setRestoreFile(file)
    setRestoreError(null)
    setRestoreSummary(null)
  }

  const handleRestore = async () => {
    if (!restoreFile || !restorePass || restoring) return
    setRestoring(true)
    setRestoreError(null)
    setRestoreSummary(null)
    try {
      const summary = await restoreEncryptedBackup(restoreFile, restorePass, {
        mode: restoreMode,
        onProgress: setRestoreProgress,
      })
      await onRestored()
      setRestoreSummary(summary)
      setRestorePass('')
    } catch (err: unknown) {
      if (err instanceof BackupDecryptionError) {
        setRestoreError(err.message)
      } else {
        setRestoreError(
          err instanceof Error ? err.message : 'Unable to restore backup file.',
        )
      }
    } finally {
      setRestoring(false)
      setRestoreProgress('')
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-forest-bg/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-forest-border bg-forest-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-forest-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-status-ok-border bg-status-ok-bg text-status-ok">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="backup-modal-title"
                className="text-sm font-semibold text-forest-text"
              >
                Encrypted Backup &amp; Sync
              </h2>
              <p className="text-xs text-forest-muted">
                Account-free Web Crypto archive (PBKDF2 600k + AES-256-GCM)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close backup modal"
            className="rounded-lg p-1.5 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex border-b border-forest-border bg-forest-bg/50 px-5 pt-2">
          {(['export', 'restore'] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`border-b-2 px-4 py-2 text-xs font-medium capitalize transition-colors ${
                tab === item
                  ? 'border-forest-accent text-forest-accent-hover'
                  : 'border-transparent text-forest-muted hover:text-forest-text'
              }`}
            >
              {item === 'export' ? 'Export Encrypted Backup' : 'Restore .sanctum Backup'}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {tab === 'export' ? (
            <>
              <div className="space-y-2 text-xs">
                <span className="font-medium text-forest-muted">Backup Scope</span>
                <div className="space-y-1.5">
                  {(
                    [
                      {
                        id: 'metadata-and-notes',
                        label: 'Metadata, Progress & Notes (Fast)',
                        desc: 'Books, shelves, reading sessions, progress, preferences & highlights.',
                      },
                      {
                        id: 'full',
                        label: 'Full Library + Book Files',
                        desc: 'Includes managed OPFS/IDB binaries (skips zero-copy mounted folder files).',
                      },
                      {
                        id: 'notes-only',
                        label: 'Notes & Highlights Only',
                        desc: 'Lightweight annotations archive with minimal book descriptors.',
                      },
                    ] as Array<{ id: BackupScope; label: string; desc: string }>
                  ).map((option) => (
                    <label
                      key={option.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                        scope === option.id
                          ? 'border-forest-accent/50 bg-forest-accent/10'
                          : 'border-forest-border bg-forest-bg/50 hover:border-forest-border'
                      }`}
                    >
                      <input
                        type="radio"
                        name="backup-scope"
                        checked={scope === option.id}
                        onChange={() => setScope(option.id)}
                        className="mt-0.5 accent-forest-accent"
                      />
                      <span>
                        <span className="block font-medium text-forest-text">
                          {option.label}
                        </span>
                        <span className="block text-[11px] text-forest-muted">
                          {option.desc}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-forest-muted">
                    Encryption Passphrase (min. 8 characters)
                  </span>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-forest-dim" />
                    <input
                      type={showExportPass ? 'text' : 'password'}
                      value={exportPass}
                      onChange={(e) => setExportPass(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Choose a strong passphrase…"
                      className="w-full rounded-lg border border-forest-border bg-forest-bg py-2 pl-8 pr-9 text-sm text-forest-text outline-none focus:border-forest-accent"
                    />
                    <button
                      type="button"
                      onClick={() => setShowExportPass((v) => !v)}
                      aria-label={showExportPass ? 'Hide passphrase' : 'Show passphrase'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-forest-muted hover:text-forest-text"
                    >
                      {showExportPass ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </label>

                {exportPass && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-forest-elevated">
                      <div
                        className={`h-full rounded-full transition-all ${strength.barClass}`}
                        style={{ width: `${strength.score}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-forest-muted">
                      Strength: <span className="text-forest-text">{strength.label}</span>
                    </p>
                  </div>
                )}

                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-forest-muted">
                    Confirm Passphrase
                  </span>
                  <input
                    type={showExportPass ? 'text' : 'password'}
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Re-enter passphrase…"
                    className="w-full rounded-lg border border-forest-border bg-forest-bg px-3 py-2 text-sm text-forest-text outline-none focus:border-forest-accent"
                  />
                </label>
                {confirmPass && exportPass !== confirmPass && (
                  <p className="text-[11px] text-status-danger">
                    Passphrases do not match.
                  </p>
                )}
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-status-ok-border bg-status-ok-bg p-3 text-[11px] text-status-ok">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-status-ok" />
                <p>
                  Encrypted locally with a non-extractable Web Crypto key
                  derived via <strong>PBKDF2 (SHA-256, 600,000 iterations)</strong>{' '}
                  and <strong>AES-256-GCM</strong>. Your passphrase is never stored
                  or transmitted—if forgotten, the backup cannot be recovered.
                </p>
              </div>

              {exporting && exportProgress && (
                <div className="flex items-center gap-2 text-xs text-forest-accent-hover">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{exportProgress}</span>
                </div>
              )}

              {exportError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-status-danger-border bg-status-danger-bg p-3 text-xs text-status-danger"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-danger" />
                  <span>{exportError}</span>
                </div>
              )}

              {exportStats && (
                <div
                  role="status"
                  className="rounded-xl border border-status-ok-border bg-status-ok-bg p-3 text-xs text-status-ok"
                >
                  <p className="inline-flex items-center gap-1.5 font-semibold text-status-ok">
                    <CheckCircle2 className="h-4 w-4 text-status-ok" />
                    Encrypted archive downloaded ({formatBytes(exportStats.encryptedBytes)})
                  </p>
                  <p className="mt-1 text-[11px] text-status-ok opacity-90">
                    {exportStats.booksCount} books · {exportStats.binariesCount}{' '}
                    binaries · {exportStats.annotationsCount} annotations ·{' '}
                    {exportStats.vocabularyCount} vocab ·{' '}
                    {exportStats.opdsCatalogsCount} catalogs ·{' '}
                    {exportStats.readingSessionsCount} sessions
                    {exportStats.skippedFolderBooks > 0
                      ? ` · ${exportStats.skippedFolderBooks} folder-linked books skipped`
                      : ''}
                  </p>
                </div>
              )}
            </>
          ) : (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".sanctum,.json"
                onChange={handleRestoreFileChange}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center gap-1.5 rounded-xl border border-dashed border-forest-border bg-forest-bg/50 p-5 text-center transition-colors hover:border-forest-accent/60"
              >
                <Upload className="h-5 w-5 text-forest-accent" />
                <span className="text-xs font-medium text-forest-text">
                  {restoreFile ? restoreFile.name : 'Choose a .sanctum backup file'}
                </span>
                <span className="text-[11px] text-forest-muted">
                  {restoreFile
                    ? formatBytes(restoreFile.size)
                    : 'Authenticated AES-256-GCM archives only'}
                </span>
              </button>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-forest-muted">
                  Backup Passphrase
                </span>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-forest-dim" />
                  <input
                    type={showRestorePass ? 'text' : 'password'}
                    value={restorePass}
                    onChange={(e) => setRestorePass(e.target.value)}
                    autoComplete="current-password"
                    placeholder="Enter archive passphrase…"
                    className="w-full rounded-lg border border-forest-border bg-forest-bg py-2 pl-8 pr-9 text-sm text-forest-text outline-none focus:border-forest-accent"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRestorePass((v) => !v)}
                    aria-label={showRestorePass ? 'Hide passphrase' : 'Show passphrase'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-forest-muted hover:text-forest-text"
                  >
                    {showRestorePass ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </label>

              <div className="space-y-1.5 text-xs">
                <span className="font-medium text-forest-muted">Restore Mode</span>
                <div className="grid grid-cols-2 gap-2">
                  <label
                    className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 ${
                      restoreMode === 'merge'
                        ? 'border-forest-accent/50 bg-forest-accent/10'
                        : 'border-forest-border bg-forest-bg/50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="restore-mode"
                      checked={restoreMode === 'merge'}
                      onChange={() => setRestoreMode('merge')}
                      className="mt-0.5 accent-forest-accent"
                    />
                    <span>
                      <span className="block font-medium text-forest-text">
                        Merge
                      </span>
                      <span className="block text-[10px] text-forest-muted">
                        Keep existing data, add missing/newer records.
                      </span>
                    </span>
                  </label>
                  <label
                    className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 ${
                      restoreMode === 'replace'
                        ? 'border-status-warn-border bg-status-warn-bg'
                        : 'border-forest-border bg-forest-bg/50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="restore-mode"
                      checked={restoreMode === 'replace'}
                      onChange={() => setRestoreMode('replace')}
                      className="mt-0.5 accent-amber-500"
                    />
                    <span>
                      <span className="block font-medium text-forest-text">
                        Replace
                      </span>
                      <span className="block text-[10px] text-status-warn">
                        Wipes current library first (OCR packs kept).
                      </span>
                    </span>
                  </label>
                </div>
              </div>

              {restoreMode === 'replace' && (
                <div className="flex items-start gap-2 rounded-xl border border-status-warn-border bg-status-warn-bg p-2.5 text-[11px] text-status-warn">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-warn" />
                  <span>
                    Replace mode clears local books, notes, shelves, and
                    sessions after verifying your passphrase and archive integrity.
                  </span>
                </div>
              )}

              {restoring && restoreProgress && (
                <div className="flex items-center gap-2 text-xs text-forest-accent-hover">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{restoreProgress}</span>
                </div>
              )}

              {restoreError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-status-danger-border bg-status-danger-bg p-3 text-xs text-status-danger"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-status-danger" />
                  <span>{restoreError}</span>
                </div>
              )}

              {restoreSummary && (
                <div
                  role="status"
                  className="rounded-xl border border-status-ok-border bg-status-ok-bg p-3 text-xs text-status-ok"
                >
                  <p className="inline-flex items-center gap-1.5 font-semibold text-status-ok">
                    <CheckCircle2 className="h-4 w-4 text-status-ok" />
                    Restore complete ({restoreSummary.mode})
                  </p>
                  <p className="mt-1 text-[11px] text-status-ok opacity-90">
                    {restoreSummary.booksRestored} books ·{' '}
                    {restoreSummary.binariesRestored} binaries ·{' '}
                    {restoreSummary.annotationsRestored} annotations ·{' '}
                    {restoreSummary.vocabularyRestored} vocab ·{' '}
                    {restoreSummary.opdsCatalogsRestored} catalogs ·{' '}
                    {restoreSummary.shelvesRestored} shelves ·{' '}
                    {restoreSummary.readingSessionsRestored} sessions
                  </p>
                  {restoreSummary.opdsCatalogsRejected > 0 && (
                    <p className="mt-1 text-[11px] text-status-warn">
                      {restoreSummary.opdsCatalogsRejected} custom catalog
                      {restoreSummary.opdsCatalogsRejected === 1 ? '' : 's'} with
                      unsafe URLs were rejected.
                    </p>
                  )}
                  {restoreSummary.folderBooksNeedingRelink > 0 && (
                    <p className="mt-1 text-[11px] text-status-warn">
                      {restoreSummary.folderBooksNeedingRelink} folder-linked
                      entries need their local folder mounted again on this
                      device.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-forest-border bg-forest-bg/60 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-forest-border px-3 py-2 text-xs font-medium text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            Close
          </button>

          {tab === 'export' ? (
            <button
              type="button"
              disabled={!canExport}
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-forest-accent px-4 py-2 text-xs font-semibold text-forest-on-accent transition-colors hover:bg-forest-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Export .sanctum
            </button>
          ) : (
            <button
              type="button"
              disabled={!restoreFile || !restorePass || restoring}
              onClick={() => void handleRestore()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {restoring ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              Decrypt &amp; Restore
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
