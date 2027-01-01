import { APP_THEMES, type AppThemeId } from '../theme/appThemes'
import type {
  ReaderFontFamily,
  ReaderPreferences,
  ReaderTheme,
} from '../types/book'

export interface ThemePalette {
  name: string
  colorScheme: 'dark' | 'light'
  outerBg: string
  pageBg: string
  text: string
  muted: string
  border: string
  link: string
  codeBg: string
  codeText: string
}

export const READER_THEME_PALETTES: Record<ReaderTheme, ThemePalette> = {
  dark: {
    name: 'Dark',
    colorScheme: 'dark',
    outerBg: '#0f172a',
    pageBg: '#131c2e',
    text: '#e2e8f0',
    muted: '#94a3b8',
    border: '#263244',
    link: '#7dd3fc',
    codeBg: '#0b1120',
    codeText: '#e2e8f0',
  },
  midnight: {
    name: 'Midnight',
    colorScheme: 'dark',
    outerBg: '#020617',
    pageBg: '#05080f',
    text: '#cbd5e1',
    muted: '#64748b',
    border: '#1e293b',
    link: '#38bdf8',
    codeBg: '#0f172a',
    codeText: '#e2e8f0',
  },
  sepia: {
    name: 'Sepia',
    colorScheme: 'light',
    outerBg: '#e8dfd0',
    pageBg: '#f6f0e3',
    text: '#2d241b',
    muted: '#6c5c4a',
    border: '#d6c8b0',
    link: '#1d4ed8',
    codeBg: '#ece3d2',
    codeText: '#2c2218',
  },
  light: {
    name: 'Light',
    colorScheme: 'light',
    outerBg: '#eef2f6',
    pageBg: '#ffffff',
    text: '#0f172a',
    muted: '#475569',
    border: '#cbd5e1',
    link: '#0369a1',
    codeBg: '#f1f5f9',
    codeText: '#0f172a',
  },
}

/**
 * Harmonized dark page palettes used when followAppTheme is active on dark app
 * themes so reader pages blend gently with Forest Study or Library Ember
 * instead of clashing with a cool navy background.
 */
export const AUTO_DARK_READER_PALETTES: Partial<
  Record<AppThemeId, ThemePalette>
> = {
  forest: {
    name: 'Dark',
    colorScheme: 'dark',
    outerBg: '#0d1411',
    pageBg: '#111916',
    text: '#e4ece6',
    muted: '#9db0a4',
    border: '#283830',
    link: '#9dcf9e',
    codeBg: '#0b120f',
    codeText: '#e4ece6',
  },
  ember: {
    name: 'Dark',
    colorScheme: 'dark',
    outerBg: '#14100c',
    pageBg: '#191410',
    text: '#efe6d8',
    muted: '#b8ac9a',
    border: '#382f25',
    link: '#ebb46d',
    codeBg: '#120e0a',
    codeText: '#efe6d8',
  },
}

// Local/system font stacks only — zero CDN or external font downloads.
export const READER_FONT_STACKS: Record<ReaderFontFamily, string> = {
  serif: 'Georgia, Cambria, "Times New Roman", Times, serif',
  literary: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif',
  sans: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
}

export function isDarkReaderTheme(theme: ReaderTheme): boolean {
  return theme === 'dark' || theme === 'midnight'
}

export function resolveEffectiveReaderTheme(
  preferences: Pick<ReaderPreferences, 'theme' | 'followAppTheme'>,
  appThemeId: AppThemeId,
): ReaderTheme {
  const followApp = preferences.followAppTheme !== false
  if (!followApp) return preferences.theme
  return APP_THEMES[appThemeId].isDark ? 'dark' : 'light'
}

export function resolveEffectivePdfTheme(
  preferences: Pick<ReaderPreferences, 'pdfTheme' | 'followAppTheme'>,
  appThemeId?: AppThemeId,
): ReaderPreferences['pdfTheme'] {
  const followApp = preferences.followAppTheme !== false
  if (followApp && appThemeId) {
    return APP_THEMES[appThemeId].isDark ? 'dark' : 'original'
  }
  return preferences.pdfTheme
}

export function resolveReaderPalette(
  preferences: Pick<ReaderPreferences, 'theme' | 'followAppTheme'>,
  appThemeId: AppThemeId,
): ThemePalette {
  const followApp = preferences.followAppTheme !== false
  const effectiveTheme = resolveEffectiveReaderTheme(preferences, appThemeId)
  if (followApp && effectiveTheme === 'dark') {
    return AUTO_DARK_READER_PALETTES[appThemeId] ?? READER_THEME_PALETTES.dark
  }
  return READER_THEME_PALETTES[effectiveTheme]
}

/**
 * Builds CSS injected into foliate-js chapter documents.
 * In Visual-Safe Dark Mode, photos (<img>/<picture>) are never inverted; only
 * .sanctum-transparent-visual elements receive a soft light matte for legibility.
 */
export function buildReaderCss(
  preferences: ReaderPreferences,
  appThemeId?: AppThemeId,
): string {
  const effectiveTheme = appThemeId
    ? resolveEffectiveReaderTheme(preferences, appThemeId)
    : preferences.theme
  const palette = appThemeId
    ? resolveReaderPalette(preferences, appThemeId)
    : READER_THEME_PALETTES[preferences.theme]
  const fontFamily = READER_FONT_STACKS[preferences.fontFamily]
  const fontSize = Math.min(180, Math.max(80, Math.round(preferences.fontSize)))
  const lineHeight = Math.min(
    2.2,
    Math.max(1.2, Number(preferences.lineHeight.toFixed(2))),
  )
  const align = preferences.textAlign === 'justify' ? 'justify' : 'start'
  const hyphens = preferences.hyphenate ? 'auto' : 'none'
  const darkVisualRules =
    isDarkReaderTheme(effectiveTheme) && preferences.visualSafeDark
      ? `
  img, picture, video {
    filter: none !important;
  }
  .sanctum-transparent-visual {
    background-color: rgba(241, 245, 249, 0.92) !important;
    padding: 6px !important;
    border-radius: 6px !important;
    box-sizing: border-box !important;
  }`
      : ''

  return `
  @namespace epub "http://www.idpf.org/2007/ops";
  :root, html, body {
    color-scheme: ${palette.colorScheme};
    background-color: ${palette.pageBg} !important;
    color: ${palette.text} !important;
  }
  html, body, p, div, span, section, article, main, header, footer, aside,
  h1, h2, h3, h4, h5, h6, li, ul, ol, dl, dt, dd, blockquote, figcaption,
  cite, em, strong, i, b, u, s, small, sub, sup, td, th, caption, label, font,
  pre, code {
    color: ${palette.text} !important;
  }
  div:not(.sanctum-transparent-visual),
  section:not(.sanctum-transparent-visual),
  article:not(.sanctum-transparent-visual),
  main:not(.sanctum-transparent-visual),
  header:not(.sanctum-transparent-visual),
  footer:not(.sanctum-transparent-visual),
  aside:not(.sanctum-transparent-visual),
  p:not(.sanctum-transparent-visual),
  span:not(.sanctum-transparent-visual),
  li:not(.sanctum-transparent-visual),
  blockquote:not(.sanctum-transparent-visual),
  table:not(.sanctum-transparent-visual),
  thead:not(.sanctum-transparent-visual),
  tbody:not(.sanctum-transparent-visual),
  tr:not(.sanctum-transparent-visual),
  td:not(.sanctum-transparent-visual),
  th:not(.sanctum-transparent-visual) {
    background-color: transparent !important;
  }
  body {
    font-family: ${fontFamily} !important;
    font-size: ${fontSize}% !important;
    line-height: ${lineHeight} !important;
  }
  p, li, blockquote, dd {
    font-family: inherit;
    line-height: ${lineHeight} !important;
    text-align: ${align};
    -webkit-hyphens: ${hyphens};
    hyphens: ${hyphens};
    orphans: 2;
    widows: 2;
  }
  sup, sub {
    line-height: 0;
  }
  p {
    margin-block: 0.7em;
  }
  [align="left"] { text-align: left; }
  [align="right"] { text-align: right; }
  [align="center"] { text-align: center; }
  [align="justify"] { text-align: justify; }
  h1, h2, h3, h4, h5, h6 {
    color: ${palette.text} !important;
    line-height: 1.3;
  }
  a, a *, a:link, a:visited {
    color: ${palette.link} !important;
  }
  pre, code {
    font-family: ${READER_FONT_STACKS.mono} !important;
    background-color: ${palette.codeBg} !important;
    color: ${palette.codeText} !important;
  }
  pre {
    white-space: pre-wrap !important;
    padding: 0.75rem;
    border-radius: 0.5rem;
    border: 1px solid ${palette.border};
    overflow-x: auto;
  }
  img, svg {
    max-width: 100%;
    height: auto;
  }
  table, th, td {
    border-color: ${palette.border};
  }
  aside[epub|type~="endnote"],
  aside[epub|type~="footnote"],
  aside[epub|type~="note"],
  aside[epub|type~="rearnote"] {
    display: none;
  }${darkVisualRules}
`.trim()
}
