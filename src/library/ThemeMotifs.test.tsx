import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { AppThemeId } from '../theme/appThemes'
import { getBookInitials } from './metadataNormalize'
import {
  ThemeFallbackCover,
  ThemeLibraryBackdrop,
  ThemeReadingProgress,
} from './ThemeMotifs'

afterEach(() => {
  cleanup()
})

describe('getBookInitials', () => {
  it('derives uppercase initials for standard multi-word titles', () => {
    expect(getBookInitials('Clean Code')).toBe('CC')
    expect(getBookInitials('Atomic Habits')).toBe('AH')
  })

  it('skips leading articles and minor connecting words', () => {
    expect(getBookInitials('The Psychology of Money')).toBe('PM')
    expect(getBookInitials('A Brief History of Time')).toBe('BH')
    expect(getBookInitials('An Introduction to Algorithms')).toBe('IA')
    expect(getBookInitials('The Hobbit')).toBe('H')
  })

  it('handles single-word titles cleanly', () => {
    expect(getBookInitials('Dune')).toBe('D')
    expect(getBookInitials('The')).toBe('T')
  })

  it('handles punctuation, digits, and empty titles', () => {
    expect(getBookInitials('“Hands-On” Machine Learning!')).toBe('HM')
    expect(getBookInitials('1984')).toBe('1')
    expect(getBookInitials('... — !')).toBe('')
  })
})

describe('ThemeFallbackCover', () => {
  it('renders only a monogram and decorative motif without duplicating the title', () => {
    const themes: AppThemeId[] = ['forest', 'ember', 'meadow', 'sakura']
    for (const themeId of themes) {
      const { container, unmount } = render(
        <ThemeFallbackCover
          themeId={themeId}
          title="The Psychology of Money"
        />,
      )
      const root = container.firstElementChild
      expect(root?.getAttribute('aria-hidden')).toBe('true')
      expect(root?.textContent?.trim()).toBe('PM')
      expect(root?.textContent).not.toContain('Psychology')
      expect(root?.textContent).not.toContain('Money')
      unmount()
    }
  })

  it('omits empty monogram text when a title has no alphanumeric characters', () => {
    const { container } = render(
      <ThemeFallbackCover themeId="forest" title="***" />,
    )
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true')
    expect(container.textContent?.trim()).toBe('')
  })
})

describe('ThemeReadingProgress (sakura)', () => {
  it('hides the circular progress tip dot at 0%', () => {
    const { container } = render(
      <ThemeReadingProgress themeId="sakura" percent={0} label="Book progress" />,
    )
    expect(screen.getByRole('progressbar')).toBeTruthy()
    expect(container.querySelector('span[aria-hidden="true"]')).toBeNull()
  })

  it('renders the circular progress tip dot when progress is above 0%', () => {
    const { container, rerender } = render(
      <ThemeReadingProgress
        themeId="sakura"
        percent={25}
        label="Book progress"
      />,
    )
    const dot = container.querySelector<HTMLSpanElement>(
      'span[aria-hidden="true"]',
    )
    expect(dot).not.toBeNull()
    expect(dot?.style.left).toBe('25%')

    rerender(
      <ThemeReadingProgress
        themeId="sakura"
        percent={100}
        label="Book progress"
      />,
    )
    const fullDot = container.querySelector<HTMLSpanElement>(
      'span[aria-hidden="true"]',
    )
    expect(fullDot).not.toBeNull()
    expect(fullDot?.style.left).toBe('100%')
  })
})

describe('ThemeLibraryBackdrop mobile visibility', () => {
  it('keeps both ember shadowed left books and lit right books/cup visible on phones', () => {
    const { container } = render(<ThemeLibraryBackdrop themeId="ember" />)
    const leftBooks = container.querySelector('svg[viewBox="0 0 210 150"]')
    const rightBooks = container.querySelector('svg[viewBox="0 0 560 150"]')

    expect(leftBooks).not.toBeNull()
    expect(rightBooks).not.toBeNull()
    expect(leftBooks?.getAttribute('class')).not.toContain('hidden')
    expect(rightBooks?.getAttribute('class')).not.toContain('hidden')
  })

  it('positions the meadow sun high above the empty card and lower when filters are shown', () => {
    const { container, rerender } = render(
      <ThemeLibraryBackdrop themeId="meadow" hasFiltersRow={false} />,
    )
    const emptySun = container.querySelector('svg[viewBox="0 0 220 220"]')
    expect(emptySun).not.toBeNull()
    expect(emptySun?.getAttribute('class')).toContain('top-[78px]')
    expect(emptySun?.getAttribute('class')).toContain('sm:top-[92px]')

    rerender(<ThemeLibraryBackdrop themeId="meadow" hasFiltersRow />)
    const filteredSun = container.querySelector('svg[viewBox="0 0 220 220"]')
    expect(filteredSun).not.toBeNull()
    expect(filteredSun?.getAttribute('class')).toContain('top-[190px]')
    expect(filteredSun?.getAttribute('class')).toContain('sm:top-[140px]')
  })
})
