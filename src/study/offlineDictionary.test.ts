import { gzipSync, strToU8 } from 'fflate'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clearDictionaryRuntimeCache,
  getBuiltinDictionaryCount,
  getShardPrefix,
  lookupOfflineDefinition,
  lookupOfflineWordAsync,
  normalizeWord,
} from './offlineDictionary'

function makeGzipShard(payload: unknown): Uint8Array<ArrayBuffer> {
  const compressed = gzipSync(strToU8(JSON.stringify(payload)), { level: 6 })
  const copy = new Uint8Array(new ArrayBuffer(compressed.byteLength))
  copy.set(compressed)
  return copy
}

function makeResponse(body: BodyInit, status = 200): Response {
  return new Response(body, { status })
}

describe('offlineDictionary', () => {
  afterEach(() => {
    clearDictionaryRuntimeCache()
    vi.restoreAllMocks()
  })

  it('ships with 200+ curated offline definitions', () => {
    expect(getBuiltinDictionaryCount()).toBeGreaterThanOrEqual(200)
  })

  it('normalizes casing, surrounding punctuation, and possessives', () => {
    expect(normalizeWord('  “Bayesian’s!” ')).toBe('bayesian')
    expect(normalizeWord('ENTROPY.')).toBe('entropy')
  })

  it('routes shard prefixes identically to the compiler script', () => {
    expect(getShardPrefix('ephemeral')).toBe('ep')
    expect(getShardPrefix('a')).toBe('_')
    expect(getShardPrefix('42')).toBe('_')
    expect(getShardPrefix('break the ice')).toBe('br')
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

  it('loads sharded gzip Wiktionary entries with IPA, multiple senses, idioms, redirects, and LRU caching', async () => {
    const epBytes = makeGzipShard({
      w: {
        ephemeral: {
          p: '/ɪˈfɛm.ə.ɹəl/',
          d: [
            ['adj.', 'Lasting for a very short period of time.'],
            ['n.', 'Something which lasts for a short period of time.'],
          ],
        },
      },
    })
    const weBytes = makeGzipShard({
      w: {
        went: {
          p: '/wɛnt/',
          r: ['go', 'simple past tense of go'],
        },
      },
    })
    const goBytes = makeGzipShard({
      w: {
        go: {
          p: '/ɡoʊ/',
          d: [['v.', 'To move from one place to another.']],
        },
      },
    })
    const brBytes = makeGzipShard({
      w: {
        'break the ice': {
          d: [['phr.', 'To start a conversation in a tense or awkward setting.']],
        },
      },
    })

    const manifest = {
      version: 1,
      generatedAt: '2026-12-31T00:00:00.000Z',
      source: 'English Wiktionary via Kaikki.org',
      license: 'CC-BY-SA 4.0 / GFDL',
      totalWords: 4,
      totalRedirects: 1,
      totalBytes: epBytes.byteLength + weBytes.byteLength + goBytes.byteLength + brBytes.byteLength,
      shards: {
        ep: { bytes: epBytes.byteLength, words: 1 },
        we: { bytes: weBytes.byteLength, words: 1 },
        go: { bytes: goBytes.byteLength, words: 1 },
        br: { bytes: brBytes.byteLength, words: 1 },
      },
    }

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url === '/dict/manifest.json') {
        return makeResponse(JSON.stringify(manifest))
      }
      if (url === '/dict/ep.bin') return makeResponse(epBytes)
      if (url === '/dict/we.bin') return makeResponse(weBytes)
      if (url === '/dict/go.bin') return makeResponse(goBytes)
      if (url === '/dict/br.bin') return makeResponse(brBytes)
      return makeResponse('Not found', 404)
    })
    vi.stubGlobal('fetch', fetchMock)

    // Exact lookup with IPA + multiple senses
    const eph = await lookupOfflineWordAsync('Ephemeral', {})
    expect(eph).toMatchObject({
      word: 'ephemeral',
      matchedWord: 'ephemeral',
      ipa: '/ɪˈfɛm.ə.ɹəl/',
      source: 'wiktionary',
    })
    expect(eph?.senses).toHaveLength(2)

    // LRU cache hit: second lookup does not re-fetch manifest or ep.bin
    const callsBeforeRepeat = fetchMock.mock.calls.filter(
      (args) => String(args[0]) === '/dict/ep.bin',
    ).length
    const ephAgain = await lookupOfflineWordAsync('ephemeral', {})
    const callsAfterRepeat = fetchMock.mock.calls.filter(
      (args) => String(args[0]) === '/dict/ep.bin',
    ).length
    expect(callsBeforeRepeat).toBe(1)
    expect(callsAfterRepeat).toBe(1)
    expect(ephAgain?.ipa).toBe('/ɪˈfɛm.ə.ɹəl/')

    // Cross-shard inflection redirect: went (we.bin) -> go (go.bin)
    const went = await lookupOfflineWordAsync('went', {})
    expect(went).toMatchObject({
      word: 'went',
      matchedWord: 'go',
      ipa: '/ɡoʊ/',
      inflectionNote: 'simple past tense of go',
      source: 'wiktionary',
    })
    expect(went?.senses[0]).toEqual({
      partOfSpeech: 'v.',
      definition: 'To move from one place to another.',
    })

    // Multi-word idiom lookup
    const idiom = await lookupOfflineWordAsync('Break the ice!', {})
    expect(idiom).toMatchObject({
      word: 'break the ice',
      matchedWord: 'break the ice',
      source: 'wiktionary',
    })
    expect(idiom?.senses[0].partOfSpeech).toBe('phr.')
  })

  it('falls back gracefully to the starter dictionary when /dict/manifest.json returns 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => makeResponse('Missing', 404)),
    )

    const fallback = await lookupOfflineWordAsync('stochastic', {})
    expect(fallback).toMatchObject({
      word: 'stochastic',
      matchedWord: 'stochastic',
      source: 'starter',
    })
    expect(fallback?.senses[0].partOfSpeech).toBe('adj.')
  })
})
