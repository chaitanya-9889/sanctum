import { Palette } from 'lucide-react'
import { APP_THEME_LIST, useAppTheme } from './appThemes'

/**
 * Compact 2x2 inline theme bar rendered inside the library More menu.
 * Dark row: Forest Study, Library Ember. Light row: Open Air, Sakura.
 */
export function ThemeBar() {
  const { themeId, setTheme } = useAppTheme()

  return (
    <div
      role="none"
      className="mt-1 border-t border-forest-border px-2 pb-1.5 pt-2"
    >
      <div className="mb-1.5 flex items-center gap-2 px-1 text-xs font-medium text-forest-muted">
        <Palette
          className="h-3.5 w-3.5 shrink-0 text-forest-accent"
          aria-hidden="true"
        />
        <span>Theme</span>
      </div>
      <div
        role="radiogroup"
        aria-label="App theme"
        className="grid grid-cols-2 gap-1.5 rounded-lg border border-forest-border bg-forest-bg/80 p-1.5"
      >
        {APP_THEME_LIST.map((option) => {
          const active = option.id === themeId
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              title={`${option.name} (${option.isDark ? 'Dark' : 'Light'})`}
              onClick={() => setTheme(option.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-md border px-2.5 text-left text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-forest-accent ${
                active
                  ? 'border-forest-accent/70 bg-forest-surface text-forest-text shadow-sm'
                  : 'border-transparent text-forest-muted hover:bg-forest-elevated/80 hover:text-forest-text'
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
    </div>
  )
}
