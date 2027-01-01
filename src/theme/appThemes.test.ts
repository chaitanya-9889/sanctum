import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  APP_THEME_LIST,
  APP_THEME_STORAGE_KEY,
  APP_THEMES,
  applyAppTheme,
  buildFaviconDataUri,
  DEFAULT_APP_THEME,
  initAppTheme,
  isValidAppThemeId,
  readStoredAppTheme,
} from './appThemes'

describe('appThemes', () => {
  beforeEach(() => {
    window.localStorage.clear()
    delete document.documentElement.dataset.theme
    document.head.innerHTML = ''
    applyAppTheme(DEFAULT_APP_THEME, false)
    window.localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('defines two dark and two light distinct themes with valid #RRGGBB hex tokens', () => {
    const hexPattern = /^#[0-9A-Fa-f]{6}$/
    expect(APP_THEME_LIST.map((item) => item.id)).toEqual([
      'forest',
      'ember',
      'meadow',
      'sakura',
    ])
    expect(APP_THEME_LIST.filter((item) => item.isDark).map((i) => i.id)).toEqual([
      'forest',
      'ember',
    ])
    expect(
      APP_THEME_LIST.filter((item) => !item.isDark).map((i) => i.id),
    ).toEqual(['meadow', 'sakura'])

    const names = new Set<string>()
    const taglines = new Set<string>()
    const emptyHeadings = new Set<string>()

    for (const def of APP_THEME_LIST) {
      names.add(def.name)
      taglines.add(def.tagline)
      emptyHeadings.add(def.emptyHeading)
      for (const value of Object.values(def.colors)) {
        expect(value).toMatch(hexPattern)
      }
      expect(def.faviconSvg).toContain('<svg')
      expect(
        def.faviconSvg.replace('xmlns="http://www.w3.org/2000/svg"', ''),
      ).not.toMatch(/https?:\/\//i)
    }

    expect(names.size).toBe(4)
    expect(taglines.size).toBe(4)
    expect(emptyHeadings.size).toBe(4)
  })

  it('validates theme IDs strictly and rejects removed themes', () => {
    expect(isValidAppThemeId('forest')).toBe(true)
    expect(isValidAppThemeId('ember')).toBe(true)
    expect(isValidAppThemeId('meadow')).toBe(true)
    expect(isValidAppThemeId('sakura')).toBe(true)
    expect(isValidAppThemeId('plum')).toBe(false)
    expect(isValidAppThemeId('sepia')).toBe(false)
    expect(isValidAppThemeId('')).toBe(false)
    expect(isValidAppThemeId(null)).toBe(false)
    expect(isValidAppThemeId(42)).toBe(false)
  })

  it('falls back to forest when localStorage is empty, corrupted, or holds removed plum theme', () => {
    expect(readStoredAppTheme()).toBe('forest')
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, 'unknown-theme')
    expect(readStoredAppTheme()).toBe('forest')
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, 'plum')
    expect(readStoredAppTheme()).toBe('forest')
    expect(initAppTheme()).toBe('forest')
    expect(document.documentElement.dataset.theme).toBe('forest')
  })

  it('handles localStorage access errors gracefully', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })

    expect(readStoredAppTheme()).toBe('forest')
    expect(() => applyAppTheme('sakura', true)).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe('sakura')
  })

  it('updates dataset.theme, theme-color meta, favicon data URI, and localStorage for all four themes', () => {
    for (const id of ['ember', 'meadow', 'sakura', 'forest'] as const) {
      applyAppTheme(id, true)

      expect(document.documentElement.dataset.theme).toBe(id)
      expect(window.localStorage.getItem(APP_THEME_STORAGE_KEY)).toBe(id)

      const meta = document.querySelector<HTMLMetaElement>(
        'meta[name="theme-color"]',
      )
      expect(meta?.content.toLowerCase()).toBe(
        APP_THEMES[id].colors.bg.toLowerCase(),
      )

      const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
      expect(icon?.type).toBe('image/svg+xml')
      expect(icon?.getAttribute('href')).toBe(buildFaviconDataUri(id))
      expect(
        icon
          ?.getAttribute('href')
          ?.startsWith('data:image/svg+xml;charset=utf-8,'),
      ).toBe(true)
    }
  })

  it('initializes saved light theme synchronously without mutating localStorage', () => {
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, 'meadow')
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')

    const initialized = initAppTheme()
    expect(initialized).toBe('meadow')
    expect(document.documentElement.dataset.theme).toBe('meadow')
    expect(setItemSpy).not.toHaveBeenCalled()
  })
})
