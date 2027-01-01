import {
  AlignJustify,
  AlignLeft,
  BookOpen,
  Minus,
  Plus,
  ScrollText,
  X,
} from 'lucide-react'
import { APP_THEME_LIST, useAppTheme } from '../theme/appThemes'
import type {
  BookFormat,
  PdfTheme,
  ReaderFontFamily,
  ReaderPreferences,
  ReaderTheme,
} from '../types/book'
import {
  isDarkReaderTheme,
  READER_THEME_PALETTES,
  resolveEffectivePdfTheme,
  resolveEffectiveReaderTheme,
  resolveReaderPalette,
} from './readerStyles'

interface ReaderSettingsDrawerProps {
  format: BookFormat
  preferences: ReaderPreferences
  onChange: (next: ReaderPreferences) => void
  onClose: () => void
}

const THEME_OPTIONS: ReaderTheme[] = ['dark', 'midnight', 'sepia', 'light']
const FONT_OPTIONS: Array<{ id: ReaderFontFamily; label: string }> = [
  { id: 'literary', label: 'Literary' },
  { id: 'serif', label: 'Serif' },
  { id: 'sans', label: 'Sans' },
  { id: 'mono', label: 'Mono' },
]
const PDF_THEME_OPTIONS: Array<{ id: PdfTheme; label: string }> = [
  { id: 'original', label: 'Original' },
  { id: 'sepia', label: 'Warm Sepia' },
  { id: 'dark', label: 'Dark Comfort' },
]

export function ReaderSettingsDrawer({
  format,
  preferences,
  onChange,
  onClose,
}: ReaderSettingsDrawerProps) {
  const { themeId: appThemeId, theme: appTheme, setTheme: setAppTheme } =
    useAppTheme()
  const isPdf = format === 'pdf'
  const followAppTheme = preferences.followAppTheme !== false
  const effectiveTheme = resolveEffectiveReaderTheme(preferences, appThemeId)
  const effectivePdfTheme = resolveEffectivePdfTheme(preferences, appThemeId)
  const effectivePalette = resolveReaderPalette(preferences, appThemeId)
  const update = <K extends keyof ReaderPreferences>(
    key: K,
    value: ReaderPreferences[K],
  ) => {
    onChange({ ...preferences, [key]: value })
  }

  return (
    <div className="absolute inset-0 z-30 flex justify-end">
      <button
        type="button"
        aria-label="Close reader settings"
        onClick={onClose}
        className="flex-1 cursor-default bg-black/45"
      />
      <aside
        role="dialog"
        aria-label="Reader settings"
        className="flex h-full w-80 max-w-[90vw] flex-col border-l border-forest-border bg-forest-bg/95 shadow-2xl backdrop-blur"
      >
        <div className="flex items-center justify-between border-b border-forest-border px-4 py-3">
          <h2 className="text-sm font-semibold text-forest-text">
            Display &amp; Typography
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings panel"
            className="rounded-md p-1 text-forest-muted transition-colors hover:bg-forest-elevated hover:text-forest-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4 text-xs">
          {isPdf ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold uppercase tracking-wider text-forest-muted">
                  PDF Display Mode
                </h3>
                <button
                  type="button"
                  aria-pressed={followAppTheme}
                  onClick={() => update('followAppTheme', true)}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                    followAppTheme
                      ? 'border-forest-accent bg-forest-accent/15 text-forest-text'
                      : 'border-forest-border bg-forest-surface text-forest-muted hover:bg-forest-elevated hover:text-forest-text'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full border ${
                      effectivePdfTheme === 'original'
                        ? 'border-slate-400 bg-white'
                        : effectivePdfTheme === 'sepia'
                          ? 'border-amber-700/60 bg-[#f4ebd6]'
                          : 'border-forest-border bg-forest-surface'
                    }`}
                  />
                  Match App
                </button>
              </div>
              {followAppTheme && (
                <p className="text-[11px] text-forest-dim">
                  Auto-matched to {appTheme.name} (
                  {effectivePdfTheme === 'dark' ? 'dark' : 'original'} page).
                  Pick a mode below to override.
                </p>
              )}
              <div className="grid grid-cols-1 gap-2">
                {PDF_THEME_OPTIONS.map((opt) => {
                  const active =
                    !followAppTheme && preferences.pdfTheme === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onChange({
                          ...preferences,
                          pdfTheme: opt.id,
                          followAppTheme: false,
                        })
                      }
                      className={`flex min-h-[44px] items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                        active
                          ? 'border-forest-accent/60 bg-forest-accent/15 text-forest-text'
                          : 'border-forest-border bg-forest-surface text-forest-muted hover:border-forest-border hover:bg-forest-elevated'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={`h-3 w-3 rounded-full border ${
                          opt.id === 'original'
                            ? 'border-slate-400 bg-white'
                            : opt.id === 'sepia'
                              ? 'border-amber-700/60 bg-[#f4ebd6]'
                              : 'border-forest-border bg-forest-surface'
                        }`}
                      />
                    </button>
                  )
                })}
              </div>
              <p className="text-[11px] leading-relaxed text-forest-dim">
                When viewing in dark mode, use &ldquo;Original colors&rdquo; in
                the PDF toolbar to temporarily view unaltered diagram or photo
                colors.
              </p>
            </section>
          ) : (
            <>
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold uppercase tracking-wider text-forest-muted">
                    Page Theme
                  </h3>
                  <button
                    type="button"
                    aria-pressed={followAppTheme}
                    onClick={() => update('followAppTheme', true)}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                      followAppTheme
                        ? 'border-forest-accent bg-forest-accent/15 text-forest-text'
                        : 'border-forest-border bg-forest-surface text-forest-muted hover:bg-forest-elevated hover:text-forest-text'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full border border-forest-border/60"
                      style={{ backgroundColor: effectivePalette.pageBg }}
                    />
                    Match App
                  </button>
                </div>
                {followAppTheme && (
                  <p className="text-[11px] text-forest-dim">
                    Auto-matched to {appTheme.name} (
                    {appTheme.isDark ? 'dark' : 'light'} page). Pick a preset
                    below to override.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-2">
                  {THEME_OPTIONS.map((themeId) => {
                    const palette = READER_THEME_PALETTES[themeId]
                    const active =
                      !followAppTheme && preferences.theme === themeId
                    return (
                      <button
                        key={themeId}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onChange({
                            ...preferences,
                            theme: themeId,
                            followAppTheme: false,
                          })
                        }
                        className={`flex min-h-[44px] items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                          active
                            ? 'border-forest-accent bg-forest-accent/15 text-forest-text'
                            : 'border-forest-border bg-forest-surface text-forest-muted hover:bg-forest-elevated'
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded-full border border-forest-border/50"
                          style={{ backgroundColor: palette.pageBg }}
                        />
                        {palette.name}
                      </button>
                    )
                  })}
                </div>

                {isDarkReaderTheme(effectiveTheme) && (
                  <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-forest-border bg-forest-surface/70 px-3 py-2.5">
                    <div>
                      <span className="block font-medium text-forest-text">
                        Visual-Safe Dark Mode
                      </span>
                      <span className="block text-[11px] text-forest-dim">
                        Keeps photos natural; adds soft light mattes to
                        transparent diagrams &amp; SVGs.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferences.visualSafeDark}
                      onChange={(e) =>
                        update('visualSafeDark', e.target.checked)
                      }
                      className="h-4 w-4 accent-forest-accent"
                    />
                  </label>
                )}
              </section>

              <section className="space-y-2.5">
                <h3 className="font-semibold uppercase tracking-wider text-forest-muted">
                  Layout Flow
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => update('flow', 'paginated')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 font-medium transition-colors ${
                      preferences.flow === 'paginated'
                        ? 'border-forest-accent bg-forest-accent/15 text-forest-text'
                        : 'border-forest-border bg-forest-surface text-forest-muted hover:border-forest-border'
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    Paginated
                  </button>
                  <button
                    type="button"
                    onClick={() => update('flow', 'scrolled')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 font-medium transition-colors ${
                      preferences.flow === 'scrolled'
                        ? 'border-forest-accent bg-forest-accent/15 text-forest-text'
                        : 'border-forest-border bg-forest-surface text-forest-muted hover:border-forest-border'
                    }`}
                  >
                    <ScrollText className="h-3.5 w-3.5" />
                    Scrolled
                  </button>
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className="font-semibold uppercase tracking-wider text-forest-muted">
                  Font Family
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {FONT_OPTIONS.map((font) => (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => update('fontFamily', font.id)}
                      className={`rounded-lg border px-3 py-2 font-medium transition-colors ${
                        preferences.fontFamily === font.id
                          ? 'border-forest-accent bg-forest-accent/15 text-forest-text'
                          : 'border-forest-border bg-forest-surface text-forest-muted hover:border-forest-border'
                      }`}
                    >
                      {font.label}
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-3">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-semibold uppercase tracking-wider text-forest-muted">
                      Font Size
                    </span>
                    <span className="tabular-nums text-forest-text">
                      {preferences.fontSize}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease font size"
                      onClick={() =>
                        update('fontSize', Math.max(80, preferences.fontSize - 5))
                      }
                      className="rounded border border-forest-border bg-forest-surface p-1.5 text-forest-text hover:bg-forest-elevated"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <input
                      type="range"
                      min={80}
                      max={180}
                      step={5}
                      value={preferences.fontSize}
                      onChange={(e) =>
                        update('fontSize', Number(e.target.value))
                      }
                      className="flex-1 accent-forest-accent"
                    />
                    <button
                      type="button"
                      aria-label="Increase font size"
                      onClick={() =>
                        update(
                          'fontSize',
                          Math.min(180, preferences.fontSize + 5),
                        )
                      }
                      className="rounded border border-forest-border bg-forest-surface p-1.5 text-forest-text hover:bg-forest-elevated"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-semibold uppercase tracking-wider text-forest-muted">
                      Line Height
                    </span>
                    <span className="tabular-nums text-forest-text">
                      {preferences.lineHeight.toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Decrease line height"
                      onClick={() =>
                        update(
                          'lineHeight',
                          Math.max(
                            1.2,
                            Number((preferences.lineHeight - 0.1).toFixed(2)),
                          ),
                        )
                      }
                      className="rounded border border-forest-border bg-forest-surface p-1.5 text-forest-text hover:bg-forest-elevated"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <input
                      type="range"
                      min={1.2}
                      max={2.2}
                      step={0.05}
                      value={preferences.lineHeight}
                      onChange={(e) =>
                        update('lineHeight', Number(e.target.value))
                      }
                      className="flex-1 accent-forest-accent"
                    />
                    <button
                      type="button"
                      aria-label="Increase line height"
                      onClick={() =>
                        update(
                          'lineHeight',
                          Math.min(
                            2.2,
                            Number((preferences.lineHeight + 0.1).toFixed(2)),
                          ),
                        )
                      }
                      className="rounded border border-forest-border bg-forest-surface p-1.5 text-forest-text hover:bg-forest-elevated"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-semibold uppercase tracking-wider text-forest-muted">
                      Column Width
                    </span>
                    <span className="tabular-nums text-forest-text">
                      {preferences.maxWidth}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={560}
                    max={1040}
                    step={20}
                    value={preferences.maxWidth}
                    onChange={(e) => update('maxWidth', Number(e.target.value))}
                    className="w-full accent-forest-accent"
                  />
                </div>
              </section>

              <section className="space-y-2.5">
                <h3 className="font-semibold uppercase tracking-wider text-forest-muted">
                  Alignment &amp; Hyphenation
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => update('textAlign', 'left')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 font-medium transition-colors ${
                      preferences.textAlign === 'left'
                        ? 'border-forest-accent bg-forest-accent/15 text-forest-text'
                        : 'border-forest-border bg-forest-surface text-forest-muted hover:border-forest-border'
                    }`}
                  >
                    <AlignLeft className="h-3.5 w-3.5" />
                    Left
                  </button>
                  <button
                    type="button"
                    onClick={() => update('textAlign', 'justify')}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 font-medium transition-colors ${
                      preferences.textAlign === 'justify'
                        ? 'border-forest-accent bg-forest-accent/15 text-forest-text'
                        : 'border-forest-border bg-forest-surface text-forest-muted hover:border-forest-border'
                    }`}
                  >
                    <AlignJustify className="h-3.5 w-3.5" />
                    Justify
                  </button>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-forest-border bg-forest-surface/70 px-3 py-2">
                  <span className="font-medium text-forest-text">
                    Auto Hyphenation
                  </span>
                  <input
                    type="checkbox"
                    checked={preferences.hyphenate}
                    onChange={(e) => update('hyphenate', e.target.checked)}
                    className="h-4 w-4 accent-forest-accent"
                  />
                </label>
              </section>
            </>
          )}

          <section className="space-y-2.5 border-t border-forest-border pt-4">
            <h3 className="font-semibold uppercase tracking-wider text-forest-muted">
              App Theme
            </h3>
            <div
              role="radiogroup"
              aria-label="App chrome theme"
              className="grid grid-cols-2 gap-2"
            >
              {APP_THEME_LIST.map((option) => {
                const active = appThemeId === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    title={`${option.name} (${option.isDark ? 'Dark' : 'Light'})`}
                    onClick={() => setAppTheme(option.id)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      active
                        ? 'border-forest-accent bg-forest-accent/15 text-forest-text'
                        : 'border-forest-border bg-forest-surface text-forest-muted hover:bg-forest-elevated hover:text-forest-text'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                      style={{ backgroundColor: option.colors.accent }}
                    />
                    <span className="truncate">{option.shortLabel}</span>
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] leading-relaxed text-forest-dim">
              Changes Sanctum&rsquo;s interface colors without altering book
              page themes.
            </p>
          </section>
        </div>
      </aside>
    </div>
  )
}
