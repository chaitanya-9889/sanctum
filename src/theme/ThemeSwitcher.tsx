import { Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { APP_THEME_LIST, useAppTheme } from './appThemes'

/**
 * Compact header button opening a 3-card visual preview popover for
 * switching between Forest Study, Library Ember, and Plum Ink.
 */
export function ThemeSwitcher() {
  const { themeId, theme, setTheme } = useAppTheme()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return

    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
      }
    }
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }

    window.addEventListener('keydown', onKeydown)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeydown)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`App theme: ${theme.name}. Change theme`}
        title={`Theme: ${theme.name}`}
        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 rounded-lg border border-forest-border bg-forest-surface px-2.5 text-sm font-medium text-forest-text transition-colors hover:bg-forest-elevated sm:px-3"
      >
        <span className="inline-flex items-center -space-x-1" aria-hidden="true">
          <span
            className="h-3 w-3 rounded-full border border-forest-bg"
            style={{ backgroundColor: theme.colors.surface }}
          />
          <span
            className="h-3 w-3 rounded-full border border-forest-bg"
            style={{ backgroundColor: theme.colors.accent }}
          />
        </span>
        <span className="hidden md:inline">Theme</span>
      </button>

      {open && (
        <div
          role="radiogroup"
          aria-label="Choose Sanctum app theme"
          className="fixed inset-x-3 top-[64px] z-50 mx-auto max-w-xs space-y-2 rounded-2xl border border-forest-border bg-forest-surface p-3 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72"
        >
          <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-forest-muted">
            App Theme
          </p>

          {APP_THEME_LIST.map((option) => {
            const active = option.id === themeId
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setTheme(option.id)
                  setOpen(false)
                }}
                style={{
                  backgroundColor: option.colors.bg,
                  borderColor: active
                    ? option.colors.accent
                    : option.colors.border,
                  color: option.colors.text,
                }}
                className="flex min-h-[60px] w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-transform hover:scale-[1.01] focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-accent"
              >
                {/* Mini palette preview card */}
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: option.colors.surface,
                    borderColor: option.colors.border,
                  }}
                  className="flex h-10 w-12 shrink-0 flex-col justify-between rounded-lg border p-1.5"
                >
                  <span
                    className="h-1.5 w-7 rounded-full opacity-85"
                    style={{ backgroundColor: option.colors.text }}
                  />
                  <span
                    className="h-2 w-full rounded-full"
                    style={{ backgroundColor: option.colors.accent }}
                  />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold">
                    {option.name}
                  </span>
                  <span
                    className="block truncate text-[11px]"
                    style={{ color: option.colors.muted }}
                  >
                    {option.tagline}
                  </span>
                </span>

                {active && (
                  <span
                    style={{
                      backgroundColor: option.colors.accent,
                      color: option.colors.onAccent,
                    }}
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  >
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
