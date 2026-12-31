import { useCallback, useSyncExternalStore } from 'react'

export type AppThemeId = 'forest' | 'ember' | 'plum'

export const DEFAULT_APP_THEME: AppThemeId = 'forest'
export const APP_THEME_STORAGE_KEY = 'sanctum-app-theme'

export interface AppThemeDefinition {
  id: AppThemeId
  name: string
  tagline: string
  emptyHeading: string
  progressSuffix: string
  colors: {
    bg: string
    surface: string
    elevated: string
    border: string
    track: string
    text: string
    muted: string
    accent: string
    accentHover: string
    onAccent: string
    glow: string
  }
  faviconSvg: string
}

const LEAF_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="16" fill="#0F1714"/><path d="M49 15C31 15 17 24.5 15 49C39.5 47 49 33 49 15Z" fill="#8BBF8C"/><path d="M17 47L42 22" stroke="#0F1714" stroke-width="3.5" stroke-linecap="round"/><path d="M27 37L27 29M33 31L40 31" stroke="#0F1714" stroke-width="2.2" stroke-linecap="round"/></svg>`

const CANDLE_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="16" fill="#17130F"/><path d="M32 10C37 18 40 22 40 26.5C40 31 36.4 34 32 34C27.6 34 24 31 24 26.5C24 22 27 18 32 10Z" fill="#E0A458"/><path d="M32 19C34.2 22.8 35.4 24.8 35.4 26.8C35.4 29 33.9 30.5 32 30.5C30.1 30.5 28.6 29 28.6 26.8C28.6 24.8 29.8 22.8 32 19Z" fill="#F3EADB"/><rect x="22" y="36" width="20" height="19" rx="4" fill="#F3EADB"/><rect x="22" y="36" width="20" height="5" rx="2.5" fill="#E5D7C2"/></svg>`

const QUILL_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="16" fill="#16111C"/><path d="M49 13C35 13 21 24 19 42L27 42C38 40 49 28 49 13Z" fill="#E58FA3"/><path d="M15 51L44 19" stroke="#EEE8F4" stroke-width="3.2" stroke-linecap="round"/><path d="M32 31L26 27M37 25L32 22" stroke="#16111C" stroke-width="2" stroke-linecap="round"/></svg>`

export const APP_THEMES: Readonly<Record<AppThemeId, AppThemeDefinition>> = {
  forest: {
    id: 'forest',
    name: 'Forest Study',
    tagline: 'Your quiet corner to read',
    emptyHeading: 'Plant your first book',
    progressSuffix: 'grown',
    colors: {
      bg: '#0F1714',
      surface: '#18231E',
      elevated: '#1F2D27',
      border: '#283830',
      track: '#24342C',
      text: '#E8F0EA',
      muted: '#9DB0A4',
      accent: '#8BBF8C',
      accentHover: '#9DCF9E',
      onAccent: '#0F1714',
      glow: '#E8D58E',
    },
    faviconSvg: LEAF_FAVICON_SVG,
  },
  ember: {
    id: 'ember',
    name: 'Library Ember',
    tagline: 'Your late-night library',
    emptyHeading: 'Place your first book on the shelf',
    progressSuffix: 'read',
    colors: {
      bg: '#17130F',
      surface: '#221C16',
      elevated: '#2B241C',
      border: '#382F25',
      track: '#352B21',
      text: '#F3EADB',
      muted: '#B8AC9A',
      accent: '#E0A458',
      accentHover: '#EBB46D',
      onAccent: '#17130F',
      glow: '#F2C97D',
    },
    faviconSvg: CANDLE_FAVICON_SVG,
  },
  plum: {
    id: 'plum',
    name: 'Plum Ink',
    tagline: 'Stories after dark',
    emptyHeading: 'Begin your first story',
    progressSuffix: 'read',
    colors: {
      bg: '#16111C',
      surface: '#221B2B',
      elevated: '#2C2337',
      border: '#392E47',
      track: '#332940',
      text: '#EEE8F4',
      muted: '#ADA2BA',
      accent: '#E58FA3',
      accentHover: '#EEA3B4',
      onAccent: '#16111C',
      glow: '#F3E8C8',
    },
    faviconSvg: QUILL_FAVICON_SVG,
  },
}

export const APP_THEME_LIST: readonly AppThemeDefinition[] = [
  APP_THEMES.forest,
  APP_THEMES.ember,
  APP_THEMES.plum,
]

export function isValidAppThemeId(value: unknown): value is AppThemeId {
  return value === 'forest' || value === 'ember' || value === 'plum'
}

export function buildFaviconDataUri(themeId: AppThemeId): string {
  const svg = APP_THEMES[themeId].faviconSvg
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function readStoredAppTheme(): AppThemeId {
  try {
    const raw = window.localStorage.getItem(APP_THEME_STORAGE_KEY)
    if (isValidAppThemeId(raw)) {
      return raw
    }
  } catch {
    // Ignore storage access errors (private mode / restricted sandbox).
  }
  return DEFAULT_APP_THEME
}

let currentThemeId: AppThemeId = DEFAULT_APP_THEME
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): AppThemeId {
  return currentThemeId
}

function updateMetaThemeColor(color: string): void {
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
  }
  meta.content = color
}

function updateFaviconLink(themeId: AppThemeId): void {
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.appendChild(link)
  }
  link.type = 'image/svg+xml'
  link.href = buildFaviconDataUri(themeId)
}

/**
 * Applies the selected app chrome theme immediately to <html>, <meta theme-color>,
 * and <link rel="icon">, persists it safely in localStorage, and notifies subscribers.
 */
export function applyAppTheme(themeId: AppThemeId, persist = true): void {
  const safeId: AppThemeId = isValidAppThemeId(themeId)
    ? themeId
    : DEFAULT_APP_THEME
  currentThemeId = safeId
  const def = APP_THEMES[safeId]

  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = safeId
    updateMetaThemeColor(def.colors.bg)
    updateFaviconLink(safeId)
  }

  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(APP_THEME_STORAGE_KEY, safeId)
    } catch {
      // Ignore storage quota/access errors.
    }
  }

  for (const listener of listeners) {
    listener()
  }
}

/**
 * Synchronously initializes the saved app theme before React mounts so there is
 * zero color flash and zero inline <script> in index.html (preserving strict CSP).
 */
export function initAppTheme(): AppThemeId {
  const stored = typeof window !== 'undefined' ? readStoredAppTheme() : DEFAULT_APP_THEME
  applyAppTheme(stored, false)
  return stored
}

export function useAppTheme(): {
  themeId: AppThemeId
  theme: AppThemeDefinition
  setTheme: (id: AppThemeId) => void
} {
  const themeId = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => DEFAULT_APP_THEME,
  )
  const setTheme = useCallback((nextId: AppThemeId) => {
    applyAppTheme(nextId, true)
  }, [])

  return {
    themeId,
    theme: APP_THEMES[themeId],
    setTheme,
  }
}
