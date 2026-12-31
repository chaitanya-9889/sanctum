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

  it('defines three distinct themes with valid #RRGGBB hex tokens', () => {
    const hexPattern = /^#[0-9A-Fa-f]{6}$/
    expect(APP_THEME_LIST.map((item) => item.id)).toEqual([
      'forest',
      'ember',
      'plum',
    ])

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

    expect(names.size).toBe(3)
    expect(taglines.size).toBe(3)
    expect(emptyHeadings.size).toBe(3)
  })

  it('validates theme IDs strictly', () => {
    expect(isValidAppThemeId('forest')).toBe(true)
    expect(isValidAppThemeId('ember')).toBe(true)
    expect(isValidAppThemeId('plum')).toBe(true)
    expect(isValidAppThemeId('sepia')).toBe(false)
    expect(isValidAppThemeId('')).toBe(false)
    expect(isValidAppThemeId(null)).toBe(false)
    expect(isValidAppThemeId(42)).toBe(false)
  })

  it('falls back to forest when localStorage is empty or corrupted', () => {
    expect(readStoredAppTheme()).toBe('forest')
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, 'unknown-theme')
    expect(readStoredAppTheme()).toBe('forest')
  })

  it('handles localStorage access errors gracefully', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })

    expect(readStoredAppTheme()).toBe('forest')
    expect(() => applyAppTheme('plum', true)).not.toThrow()
    expect(document.documentElement.dataset.theme).toBe('plum')
  })

  it('updates dataset.theme, theme-color meta, favicon data URI, and localStorage', () => {
    for (const id of ['ember', 'plum', 'forest'] as const) {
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
      expect(icon?.getAttribute('href')?.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true)
    }
  })

  it('initializes saved theme synchronously without mutating localStorage', () => {
    window.localStorage.setItem(APP_THEME_STORAGE_KEY, 'ember')
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem')

    const initialized = initAppTheme()
    expect(initialized).toBe('ember')
    expect(document.documentElement.dataset.theme).toBe('ember')
    expect(setItemSpy).not.toHaveBeenCalled()
  })
})
