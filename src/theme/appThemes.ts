import { useCallback, useSyncExternalStore } from 'react'

export type AppThemeId = 'forest' | 'ember' | 'meadow' | 'sakura'

export const DEFAULT_APP_THEME: AppThemeId = 'forest'
export const APP_THEME_STORAGE_KEY = 'sanctum-app-theme'

export interface AppThemeDefinition {
  id: AppThemeId
  name: string
  shortLabel: string
  isDark: boolean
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

const MOUNTAIN_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="16" fill="#F5F8EE"/><circle cx="46" cy="18" r="6" fill="#F1C95C"/><path d="M12 48L30 20L48 48H12Z" fill="#4A6B33"/><path d="M24 29.3L30 20L36 29.3L32.8 27.6L30 30.5L27.2 27.6L24 29.3Z" fill="#FFFFFF"/><path d="M33 48L44 31L55 48H33Z" fill="#6D846C"/></svg>`

const SAKURA_FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none"><rect width="64" height="64" rx="16" fill="#FDF5F5"/><circle cx="32" cy="19" r="9.5" fill="#E27A9B"/><circle cx="44.4" cy="28" r="9.5" fill="#E27A9B"/><circle cx="39.6" cy="42.5" r="9.5" fill="#E27A9B"/><circle cx="24.4" cy="42.5" r="9.5" fill="#E27A9B"/><circle cx="19.6" cy="28" r="9.5" fill="#E27A9B"/><circle cx="32" cy="32" r="6.5" fill="#A63A63"/><circle cx="32" cy="32" r="2.5" fill="#F8CAD7"/></svg>`

export const APP_THEMES: Readonly<Record<AppThemeId, AppThemeDefinition>> = {
  forest: {
    id: 'forest',
    name: 'Forest Study',
    shortLabel: 'Forest',
    isDark: true,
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
    shortLabel: 'Ember',
    isDark: true,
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
  meadow: {
    id: 'meadow',
    name: 'Open Air',
    shortLabel: 'Open Air',
    isDark: false,
    tagline: 'Read in the open air',
    emptyHeading: 'Open your first book in the fresh air',
    progressSuffix: 'read',
    colors: {
      bg: '#F5F8EE',
      surface: '#FFFFFF',
      elevated: '#EDF3E3',
      border: '#DCE5D0',
      track: '#DCE5D0',
      text: '#23301E',
      muted: '#5D6F52',
      accent: '#4A6B33',
      accentHover: '#3D5A29',
      onAccent: '#FFFFFF',
      glow: '#F1C95C',
    },
    faviconSvg: MOUNTAIN_FAVICON_SVG,
  },
  sakura: {
    id: 'sakura',
    name: 'Sakura',
    shortLabel: 'Sakura',
    isDark: false,
    tagline: 'A quiet place to read',
    emptyHeading: 'Begin a quiet read',
    progressSuffix: 'read',
    colors: {
      bg: '#FDF5F5',
      surface: '#FFFFFF',
      elevated: '#F9ECEF',
      border: '#F0DCE1',
      track: '#F5E1E6',
      text: '#332428',
      muted: '#7D6369',
      accent: '#A63A63',
      accentHover: '#8F2F54',
      onAccent: '#FFFFFF',
      glow: '#E27A9B',
    },
    faviconSvg: SAKURA_FAVICON_SVG,
  },
}

export const APP_THEME_LIST: readonly AppThemeDefinition[] = [
  APP_THEMES.forest,
  APP_THEMES.ember,
  APP_THEMES.meadow,
  APP_THEMES.sakura,
]

export function isValidAppThemeId(value: unknown): value is AppThemeId {
  return (
    value === 'forest' ||
    value === 'ember' ||
    value === 'meadow' ||
    value === 'sakura'
  )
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
  const stored =
    typeof window !== 'undefined' ? readStoredAppTheme() : DEFAULT_APP_THEME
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
