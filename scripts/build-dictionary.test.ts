import { describe, expect, it } from 'vitest'
import {
  abbreviatePos,
  extractRedirectFromSense,
  finalizeBucket,
  getShardPrefix,
  isObsoleteSense,
  normalizeHeadword,
  processKaikkiEntry,
  sanitizeGloss,
} from './build-dictionary.mjs'

describe('build-dictionary compiler helpers', () => {
  it('routes headwords to 2-letter prefixes or _ fallback', () => {
    expect(getShardPrefix('Cipher')).toBe('ci')
    expect(getShardPrefix('break the ice')).toBe('br')
    expect(getShardPrefix('a')).toBe('_')
    expect(getShardPrefix('3D')).toBe('_')
    expect(getShardPrefix('école')).toBe('_')
  })

  it('filters invalid headwords and normalizes clean English entries', () => {
    expect(normalizeHeadword('  Break   the ice ')).toBe('break the ice')
    expect(normalizeHeadword('one two three four five')).toBeNull()
    expect(normalizeHeadword('12345')).toBeNull()
    expect(normalizeHeadword('bad {{template}}')).toBeNull()
    expect(normalizeHeadword('<script>')).toBeNull()
    expect(abbreviatePos('noun')).toBe('n.')
    expect(abbreviatePos('verb')).toBe('v.')
  })

  it('sanitizes wiki/HTML artifacts and truncates long glosses cleanly', () => {
    expect(
      sanitizeGloss("<b>Test</b> [[link|display text]] {{tag}} ''italic''"),
    ).toBe('Test display text italic')

    const longGloss = `${'word '.repeat(60)}end`
    const truncated = sanitizeGloss(longGloss, 80)
    expect(truncated.length).toBeLessThanOrEqual(80)
    expect(truncated.endsWith('…')).toBe(true)
  })

  it('detects obsolete senses and extracts form_of / alt_of redirects', () => {
    expect(isObsoleteSense({ tags: ['archaic'] })).toBe(true)
    expect(isObsoleteSense({ tags: ['transitive'] })).toBe(false)

    expect(
      extractRedirectFromSense(
        { form_of: [{ word: 'go' }], glosses: ['past tense of go'] },
        'went',
      ),
    ).toEqual(['go', 'past tense of go'])
    // Self-redirects are rejected.
    expect(
      extractRedirectFromSense(
        { alt_of: [{ word: 'go' }], glosses: ['alt of go'] },
        'go',
      ),
    ).toBeNull()
  })

  it('deprioritizes obsolete senses, merges POS lines, deduplicates, and caps at 2/POS and 4 total', () => {
    const shardMap = new Map()
    processKaikkiEntry(
      {
        lang_code: 'fr',
        word: 'test',
        pos: 'noun',
        senses: [{ glosses: ['French ignored'] }],
      },
      shardMap,
    )
    expect(shardMap.size).toBe(0)

    processKaikkiEntry(
      {
        lang_code: 'en',
        word: 'Test',
        pos: 'noun',
        sounds: [{ tags: ['General-American'], ipa: '/tɛst/' }],
        senses: [
          { tags: ['obsolete'], glosses: ['An old crucible.'] },
          { glosses: ['A procedure to evaluate quality.'] },
          { glosses: ['A procedure to evaluate quality!'] },
          { glosses: ['An examination or quiz.'] },
          { glosses: ['A third noun sense that should be capped.'] },
        ],
      },
      shardMap,
    )
    processKaikkiEntry(
      {
        lang_code: 'en',
        word: 'test',
        pos: 'verb',
        senses: [
          { glosses: ['To challenge or examine.'] },
          { glosses: ['To try out something.'] },
          { glosses: ['A third verb sense capped.'] },
        ],
      },
      shardMap,
    )

    const finalized = finalizeBucket(shardMap.get('te').get('test'))
    expect(finalized.p).toBe('/tɛst/')
    expect(finalized.d).toHaveLength(4)
    expect(finalized.d.filter(([pos]: [string, string]) => pos === 'n.')).toHaveLength(2)
    expect(finalized.d.filter(([pos]: [string, string]) => pos === 'v.')).toHaveLength(2)
    expect(
      finalized.d.some(([, def]: [string, string]) => def.includes('crucible')),
    ).toBe(false)
  })
})
