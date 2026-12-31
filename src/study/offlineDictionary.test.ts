import { describe, expect, it } from 'vitest'
import {
  getBuiltinDictionaryCount,
  lookupOfflineDefinition,
  normalizeWord,
} from './offlineDictionary'

describe('offlineDictionary', () => {
  it('ships with 200+ curated offline definitions', () => {
    expect(getBuiltinDictionaryCount()).toBeGreaterThanOrEqual(200)
  })

  it('normalizes casing, surrounding punctuation, and possessives', () => {
    expect(normalizeWord('  “Bayesian’s!” ')).toBe('bayesian')
    expect(normalizeWord('ENTROPY.')).toBe('entropy')
  })

  it('supports exact lookup and morphological suffix lemmatization (-ed, -ing, -ies)', () => {
    const exact = lookupOfflineDefinition('Stochastic')
    expect(exact).not.toBeNull()
    expect(exact?.partOfSpeech).toBe('adj.')

    const edHit = lookupOfflineDefinition('corroborated')
    expect(edHit?.lemma).toBe('corroborate')

    const ingHit = lookupOfflineDefinition('obfuscating')
    expect(ingHit?.lemma).toBe('obfuscate')

    const iesHit = lookupOfflineDefinition('dichotomies')
    expect(iesHit?.lemma).toBe('dichotomy')
  })

  it('prioritizes custom imported dictionary entries and returns null for missing words', () => {
    const customHit = lookupOfflineDefinition('sanctum', {
      sanctum: { pos: 'n.', def: 'Offline vault reader.' },
    })
    expect(customHit).toMatchObject({
      lemma: 'sanctum',
      source: 'custom',
      definition: 'Offline vault reader.',
    })

    expect(lookupOfflineDefinition('zzzznotaword123')).toBeNull()
  })
})
