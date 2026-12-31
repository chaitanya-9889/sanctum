import { describe, expect, it } from 'vitest'
import {
  DEFAULT_READER_PREFERENCES,
  type ReaderTheme,
} from '../types/book'
import { buildReaderCss, READER_THEME_PALETTES } from './readerStyles'

describe('buildReaderCss', () => {
  it('generates distinct palettes for all four themes without external font URLs', () => {
    const themes: ReaderTheme[] = ['dark', 'midnight', 'sepia', 'light']
    for (const theme of themes) {
      const css = buildReaderCss({
        ...DEFAULT_READER_PREFERENCES,
        theme,
      })
      expect(css).toContain(READER_THEME_PALETTES[theme].pageBg)
      expect(css).toContain(READER_THEME_PALETTES[theme].text)
      expect(css).not.toMatch(/https?:\/\/fonts\./i)
      expect(css).not.toMatch(/@import\s+url/i)
    }
  })

  it('respects alignment and hyphenation toggles', () => {
    const justified = buildReaderCss({
      ...DEFAULT_READER_PREFERENCES,
      textAlign: 'justify',
      hyphenate: true,
    })
    expect(justified).toContain('text-align: justify;')
    expect(justified).toContain('hyphens: auto;')
    expect(justified).toContain('-webkit-hyphens: auto;')

    const leftNoHyphen = buildReaderCss({
      ...DEFAULT_READER_PREFERENCES,
      textAlign: 'left',
      hyphenate: false,
    })
    expect(leftNoHyphen).toContain('text-align: start;')
    expect(leftNoHyphen).toContain('hyphens: none;')
  })

  it('enforces Visual-Safe Dark Mode without inverting images and mattes transparent visuals', () => {
    for (const theme of ['dark', 'midnight'] as const) {
      const css = buildReaderCss({
        ...DEFAULT_READER_PREFERENCES,
        theme,
        visualSafeDark: true,
      })
      expect(css).not.toMatch(/filter:\s*invert/i)
      expect(css).toContain('filter: none !important;')
      expect(css).toContain('.sanctum-transparent-visual')
      expect(css).toContain('rgba(241, 245, 249, 0.92)')
    }
  })

  it('omits visual-safe matte rules on light/sepia themes or when disabled', () => {
    const lightCss = buildReaderCss({
      ...DEFAULT_READER_PREFERENCES,
      theme: 'light',
      visualSafeDark: true,
    })
    expect(lightCss).not.toContain('.sanctum-transparent-visual')

    const darkDisabled = buildReaderCss({
      ...DEFAULT_READER_PREFERENCES,
      theme: 'dark',
      visualSafeDark: false,
    })
    expect(darkDisabled).not.toContain('.sanctum-transparent-visual')
  })

  it('clamps font size and line height to safe bounds', () => {
    const css = buildReaderCss({
      ...DEFAULT_READER_PREFERENCES,
      fontSize: 400,
      lineHeight: 0.5,
    })
    expect(css).toContain('font-size: 180% !important;')
    expect(css).toContain('line-height: 1.2 !important;')
  })
})
