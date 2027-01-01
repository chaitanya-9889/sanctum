import { describe, expect, it } from 'vitest'
import {
  DEFAULT_READER_PREFERENCES,
  type ReaderTheme,
} from '../types/book'
import {
  AUTO_DARK_READER_PALETTES,
  buildReaderCss,
  READER_THEME_PALETTES,
  resolveEffectivePdfTheme,
  resolveEffectiveReaderTheme,
  resolveReaderPalette,
} from './readerStyles'
import {
  enforceThemeContrast,
  TRANSPARENT_VISUAL_CLASS,
} from './visualSafeDark'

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
    expect(lightCss).not.toMatch(/^\s*\.sanctum-transparent-visual\s*\{/m)
    expect(lightCss).not.toContain('rgba(241, 245, 249, 0.92)')

    const darkDisabled = buildReaderCss({
      ...DEFAULT_READER_PREFERENCES,
      theme: 'dark',
      visualSafeDark: false,
    })
    expect(darkDisabled).not.toMatch(/^\s*\.sanctum-transparent-visual\s*\{/m)
    expect(darkDisabled).not.toContain('rgba(241, 245, 249, 0.92)')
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

  it('overrides descendant publisher text colors with !important and sets color-scheme: dark', () => {
    for (const theme of ['dark', 'midnight'] as const) {
      const palette = READER_THEME_PALETTES[theme]
      const css = buildReaderCss({
        ...DEFAULT_READER_PREFERENCES,
        theme,
      })
      expect(css).toContain('color-scheme: dark;')
      expect(css).toContain(`color: ${palette.text} !important;`)
      expect(css).toContain(`color: ${palette.link} !important;`)
      expect(css).toContain(`background-color: ${palette.pageBg} !important;`)
      expect(css).toContain('background-color: transparent !important;')
      for (const selector of ['p', 'span', 'div', 'font', 'td', 'blockquote']) {
        expect(css).toContain(selector)
      }
      expect(css).toContain('div:not(.sanctum-transparent-visual)')
      expect(css).toContain('span:not(.sanctum-transparent-visual)')
    }

    const sepiaCss = buildReaderCss({
      ...DEFAULT_READER_PREFERENCES,
      theme: 'sepia',
    })
    expect(sepiaCss).toContain('color-scheme: light;')
  })
})

describe('enforceThemeContrast', () => {
  it('neutralizes inline !important dark text, bright backgrounds, and legacy font colors on Dark/Midnight', () => {
    const doc = new DOMParser().parseFromString(
      `<!DOCTYPE html>
      <html>
        <body text="#000000" bgcolor="#ffffff">
          <p id="p1" style="color: #000000 !important; background-color: #ffffff !important;">Hardcoded black text</p>
          <font id="f1" color="#000">Legacy font tag</font>
          <div id="matte" class="${TRANSPARENT_VISUAL_CLASS}" style="background-color: #ffffff;">Diagram matte</div>
          <img id="photo" alt="photo" style="background-color: #ffffff;" />
        </body>
      </html>`,
      'text/html',
    )

    const p1 = doc.getElementById('p1') as HTMLElement
    const f1 = doc.getElementById('f1') as HTMLElement
    const matte = doc.getElementById('matte') as HTMLElement
    const photo = doc.getElementById('photo') as HTMLElement

    enforceThemeContrast(doc, {
      ...DEFAULT_READER_PREFERENCES,
      theme: 'midnight',
    })

    expect(p1.style.getPropertyValue('color')).toBe('')
    expect(p1.style.getPropertyValue('background-color')).toBe('')
    expect(f1.hasAttribute('color')).toBe(false)
    expect(doc.body.hasAttribute('text')).toBe(false)
    expect(doc.body.hasAttribute('bgcolor')).toBe(false)

    // Visual-safe matte container and <img> must remain untouched.
    expect(matte.style.getPropertyValue('background-color')).not.toBe('')
    expect(photo.style.getPropertyValue('background-color')).not.toBe('')

    // Switching back to Light restores original inline styles and attributes cleanly.
    enforceThemeContrast(doc, {
      ...DEFAULT_READER_PREFERENCES,
      theme: 'light',
    })

    expect(p1.style.getPropertyValue('color')).toBe('rgb(0, 0, 0)')
    expect(p1.style.getPropertyPriority('color')).toBe('important')
    expect(p1.style.getPropertyValue('background-color')).toBe('rgb(255, 255, 255)')
    expect(f1.getAttribute('color')).toBe('#000')
    expect(doc.body.getAttribute('text')).toBe('#000000')
    expect(doc.body.getAttribute('bgcolor')).toBe('#ffffff')
  })

  it('auto-matches dark/light contrast overrides to the active app theme when followAppTheme is enabled', () => {
    const doc = new DOMParser().parseFromString(
      '<html><body><p id="p" style="color: #000000 !important;">Text</p></body></html>',
      'text/html',
    )
    const p = doc.getElementById('p') as HTMLElement

    enforceThemeContrast(
      doc,
      { ...DEFAULT_READER_PREFERENCES, theme: 'dark', followAppTheme: true },
      'sakura',
    )
    // Sakura resolves to light page, so inline black text stays intact.
    expect(p.style.getPropertyValue('color')).toBe('rgb(0, 0, 0)')

    enforceThemeContrast(
      doc,
      { ...DEFAULT_READER_PREFERENCES, theme: 'light', followAppTheme: true },
      'forest',
    )
    // Forest resolves to dark page, so inline black text is neutralized.
    expect(p.style.getPropertyValue('color')).toBe('')
  })
})

describe('app-theme matched reader page resolution', () => {
  it('auto-resolves light app themes to light pages and dark app themes to harmonized dark pages by default', () => {
    const autoPrefs = { ...DEFAULT_READER_PREFERENCES, followAppTheme: undefined }

    expect(resolveEffectiveReaderTheme(autoPrefs, 'meadow')).toBe('light')
    expect(resolveEffectiveReaderTheme(autoPrefs, 'sakura')).toBe('light')
    expect(resolveReaderPalette(autoPrefs, 'meadow')).toEqual(
      READER_THEME_PALETTES.light,
    )
    expect(resolveReaderPalette(autoPrefs, 'sakura')).toEqual(
      READER_THEME_PALETTES.light,
    )

    expect(resolveEffectiveReaderTheme(autoPrefs, 'forest')).toBe('dark')
    expect(resolveEffectiveReaderTheme(autoPrefs, 'ember')).toBe('dark')
    expect(resolveReaderPalette(autoPrefs, 'forest')).toEqual(
      AUTO_DARK_READER_PALETTES.forest,
    )
    expect(resolveReaderPalette(autoPrefs, 'ember')).toEqual(
      AUTO_DARK_READER_PALETTES.ember,
    )

    expect(buildReaderCss(autoPrefs, 'sakura')).toContain('color-scheme: light;')
    expect(buildReaderCss(autoPrefs, 'forest')).toContain('#111916')
    expect(buildReaderCss(autoPrefs, 'ember')).toContain('#191410')
  })

  it('preserves explicit manual reader page theme choices when switching app themes', () => {
    const manualSepia = {
      ...DEFAULT_READER_PREFERENCES,
      theme: 'sepia' as const,
      followAppTheme: false,
    }
    const manualMidnight = {
      ...DEFAULT_READER_PREFERENCES,
      theme: 'midnight' as const,
      followAppTheme: false,
    }

    for (const appTheme of ['forest', 'ember', 'meadow', 'sakura'] as const) {
      expect(resolveEffectiveReaderTheme(manualSepia, appTheme)).toBe('sepia')
      expect(resolveReaderPalette(manualSepia, appTheme)).toEqual(
        READER_THEME_PALETTES.sepia,
      )
      expect(buildReaderCss(manualSepia, appTheme)).toContain(
        READER_THEME_PALETTES.sepia.pageBg,
      )

      expect(resolveEffectiveReaderTheme(manualMidnight, appTheme)).toBe(
        'midnight',
      )
      expect(resolveReaderPalette(manualMidnight, appTheme)).toEqual(
        READER_THEME_PALETTES.midnight,
      )
      expect(buildReaderCss(manualMidnight, appTheme)).toContain(
        READER_THEME_PALETTES.midnight.pageBg,
      )
    }
  })

  it('auto-matches PDF display theme to the active app theme and preserves manual overrides', () => {
    const autoPrefs = { ...DEFAULT_READER_PREFERENCES, followAppTheme: true }
    expect(resolveEffectivePdfTheme(autoPrefs, 'sakura')).toBe('original')
    expect(resolveEffectivePdfTheme(autoPrefs, 'meadow')).toBe('original')
    expect(resolveEffectivePdfTheme(autoPrefs, 'forest')).toBe('dark')
    expect(resolveEffectivePdfTheme(autoPrefs, 'ember')).toBe('dark')

    const autoUnset = { ...DEFAULT_READER_PREFERENCES, followAppTheme: undefined }
    expect(resolveEffectivePdfTheme(autoUnset, 'sakura')).toBe('original')
    expect(resolveEffectivePdfTheme(autoUnset, 'forest')).toBe('dark')

    for (const manualPdfTheme of ['sepia', 'original', 'dark'] as const) {
      const manualPrefs = {
        ...DEFAULT_READER_PREFERENCES,
        pdfTheme: manualPdfTheme,
        followAppTheme: false,
      }
      for (const appTheme of ['forest', 'ember', 'meadow', 'sakura'] as const) {
        expect(resolveEffectivePdfTheme(manualPrefs, appTheme)).toBe(
          manualPdfTheme,
        )
      }
    }
  })
})
