import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const DEFAULT_INPUT = path.join('tmp-dict', 'kaikki.org-dictionary-English.jsonl.gz')
const DEFAULT_OUTPUT_DIR = path.join('public', 'dict')

const MAX_WORDS = 4
const MAX_HEADWORD_LENGTH = 48
const MAX_GLOSS_LENGTH = 220
const MAX_REDIRECT_NOTE_LENGTH = 100
const MAX_SENSES_PER_POS = 2
const MAX_TOTAL_SENSES = 4

const POS_ABBREVIATIONS = {
  noun: 'n.',
  verb: 'v.',
  adj: 'adj.',
  adjective: 'adj.',
  adv: 'adv.',
  adverb: 'adv.',
  prep: 'prep.',
  preposition: 'prep.',
  conj: 'conj.',
  conjunction: 'conj.',
  pron: 'pron.',
  pronoun: 'pron.',
  intj: 'intj.',
  interjection: 'intj.',
  det: 'det.',
  determiner: 'det.',
  article: 'art.',
  num: 'num.',
  numeral: 'num.',
  name: 'prop. n.',
  phrase: 'phr.',
  proverb: 'prov.',
  prep_phrase: 'phr.',
  prefix: 'pref.',
  suffix: 'suf.',
  abbrev: 'abbr.',
  abbr: 'abbr.',
  contraction: 'contr.',
  particle: 'part.',
  symbol: 'sym.',
}

const OBSOLETE_TAGS = new Set(['obsolete', 'archaic', 'dated'])

function stripControlChars(str) {
  let out = ''
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i)
    if (code >= 32 && code !== 127) {
      out += str[i]
    }
  }
  return out
}

export function getShardPrefix(word) {
  const lower = String(word ?? '').trim().toLowerCase()
  const match = lower.match(/^([a-z]{2})/)
  return match ? match[1] : '_'
}

export function normalizeHeadword(raw) {
  if (typeof raw !== 'string') return null
  const cleaned = stripControlChars(raw)
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned || cleaned.length > MAX_HEADWORD_LENGTH) return null
  if (
    cleaned.includes('{{') ||
    cleaned.includes('}}') ||
    cleaned.includes('[[') ||
    cleaned.includes(']]') ||
    cleaned.includes('<') ||
    cleaned.includes('>')
  ) {
    return null
  }
  if (!/[a-zA-Z]/.test(cleaned)) return null
  const words = cleaned.split(' ')
  if (words.length > MAX_WORDS) return null
  return cleaned.toLowerCase()
}

export function abbreviatePos(rawPos) {
  if (typeof rawPos !== 'string') return ''
  const lower = rawPos.trim().toLowerCase()
  return POS_ABBREVIATIONS[lower] ?? (lower ? `${lower.slice(0, 6)}.` : '')
}

export function sanitizeGloss(rawGloss, maxLen = MAX_GLOSS_LENGTH) {
  if (typeof rawGloss !== 'string') return ''
  let text = stripControlChars(rawGloss)
  // Strip HTML tags and wiki markup artifacts safely.
  text = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\{\{[^{}]*\}\}/g, ' ')
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/''+/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (!text) return ''
  if (text.length <= maxLen) return text
  const cut = text.slice(0, maxLen - 1)
  const lastSpace = cut.lastIndexOf(' ')
  const trimmed = lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut
  return `${trimmed.replace(/[,;:\s]+$/, '')}…`
}

export function isObsoleteSense(sense) {
  if (!sense || !Array.isArray(sense.tags)) return false
  for (const tag of sense.tags) {
    if (typeof tag === 'string' && OBSOLETE_TAGS.has(tag.toLowerCase())) {
      return true
    }
  }
  return false
}

export function extractRedirectFromSense(sense, headwordKey) {
  if (!sense || typeof sense !== 'object') return null
  const refList =
    Array.isArray(sense.form_of) && sense.form_of.length > 0
      ? sense.form_of
      : Array.isArray(sense.alt_of) && sense.alt_of.length > 0
        ? sense.alt_of
        : null
  if (!refList) return null

  const firstRef = refList[0]
  const rawTarget =
    firstRef && typeof firstRef.word === 'string' ? firstRef.word : null
  const target = normalizeHeadword(rawTarget)
  if (!target || target === headwordKey) return null

  const rawNote =
    Array.isArray(sense.glosses) && typeof sense.glosses[0] === 'string'
      ? sense.glosses[0]
      : `form of ${target}`
  const note = sanitizeGloss(rawNote, MAX_REDIRECT_NOTE_LENGTH) || `form of ${target}`
  return [target, note]
}

function extractIpa(entry) {
  if (!Array.isArray(entry?.sounds)) return undefined
  let fallback
  for (const sound of entry.sounds) {
    if (!sound || typeof sound.ipa !== 'string') continue
    const ipa = stripControlChars(sound.ipa).trim()
    if (!ipa || ipa.length > 80) continue
    const tags = Array.isArray(sound.tags) ? sound.tags : []
    if (
      ipa.startsWith('/') &&
      (tags.includes('General-American') ||
        tags.includes('Received-Pronunciation') ||
        tags.includes('US') ||
        tags.includes('UK'))
    ) {
      return ipa
    }
    if (!fallback && ipa.startsWith('/')) {
      fallback = ipa
    }
  }
  return fallback
}

function glossFingerprint(gloss) {
  return gloss
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 60)
}

function getOrCreateBucket(shardMap, prefix, key) {
  let shard = shardMap.get(prefix)
  if (!shard) {
    shard = new Map()
    shardMap.set(prefix, shard)
  }
  let bucket = shard.get(key)
  if (!bucket) {
    bucket = {
      ipa: undefined,
      modernSenses: [],
      obsoleteSenses: [],
      seenFingerprints: new Set(),
      redirect: undefined,
    }
    shard.set(key, bucket)
  }
  return bucket
}

export function processKaikkiEntry(entry, shardMap) {
  if (!entry || entry.lang_code !== 'en') return false
  const key = normalizeHeadword(entry.word)
  if (!key || !Array.isArray(entry.senses) || entry.senses.length === 0) {
    return false
  }

  const pos = abbreviatePos(entry.pos)
  const ipa = extractIpa(entry)
  const prefix = getShardPrefix(key)
  let bucket = null

  const ensureBucket = () => {
    if (!bucket) {
      bucket = getOrCreateBucket(shardMap, prefix, key)
      if (ipa && !bucket.ipa) {
        bucket.ipa = ipa
      }
    }
    return bucket
  }

  let addedAnything = false
  for (const sense of entry.senses) {
    if (!sense || typeof sense !== 'object') continue
    if (Array.isArray(sense.tags) && sense.tags.includes('no-gloss')) continue

    const redirect = extractRedirectFromSense(sense, key)
    if (redirect) {
      const targetBucket = ensureBucket()
      if (!targetBucket.redirect) {
        targetBucket.redirect = redirect
        addedAnything = true
      }
      continue
    }

    const rawGloss =
      Array.isArray(sense.glosses) && typeof sense.glosses[0] === 'string'
        ? sense.glosses[0]
        : ''
    const gloss = sanitizeGloss(rawGloss)
    if (!gloss) continue

    const fp = glossFingerprint(gloss)
    if (!fp) continue

    const targetBucket = ensureBucket()
    if (targetBucket.seenFingerprints.has(fp)) continue
    targetBucket.seenFingerprints.add(fp)

    const list = isObsoleteSense(sense)
      ? targetBucket.obsoleteSenses
      : targetBucket.modernSenses
    list.push([pos, gloss])
    addedAnything = true
  }

  return addedAnything
}

export function finalizeBucket(bucket) {
  const candidates =
    bucket.modernSenses.length > 0
      ? bucket.modernSenses
      : bucket.obsoleteSenses

  const posCounts = new Map()
  const selected = []
  for (const pair of candidates) {
    if (selected.length >= MAX_TOTAL_SENSES) break
    const [pos] = pair
    const used = posCounts.get(pos) ?? 0
    if (used >= MAX_SENSES_PER_POS) continue
    posCounts.set(pos, used + 1)
    selected.push(pair)
  }

  if (selected.length === 0 && !bucket.redirect) return null

  const out = {}
  if (bucket.ipa) out.p = bucket.ipa
  if (selected.length > 0) out.d = selected
  if (bucket.redirect) out.r = bucket.redirect
  return out
}

function buildLicenseText() {
  return [
    'Sanctum Offline English Dictionary Data',
    '=======================================',
    '',
    'Source: English Wiktionary extracted via Kaikki.org (https://kaikki.org/dictionary/English/)',
    'Original Contributors: Wiktionary contributors (https://en.wiktionary.org/)',
    'Extraction Tooling: Wiktextract by Tatu Ylonen',
    '',
    'License:',
    '  This dictionary dataset is dual-licensed under:',
    '  - Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)',
    '    https://creativecommons.org/licenses/by-sa/4.0/',
    '  - GNU Free Documentation License (GFDL)',
    '    https://www.gnu.org/licenses/fdl-1.3.html',
    '',
    'Adaptations made by Sanctum:',
    '  - Filtered strictly to English entries (lang_code === "en").',
    '  - Normalized headwords (up to 4 words, <= 48 chars), stripped wiki/HTML markup,',
    '    deprioritized obsolete/archaic/dated senses when modern senses exist, capped to',
    '    2 senses per part of speech and 4 senses per headword, retained IPA and inflection',
    '    redirects, partitioned into 2-letter prefix shards, and gzip-compressed as .bin.',
    '',
  ].join('\n')
}

async function main() {
  const inputPath = process.argv[2] || DEFAULT_INPUT
  const outputDir = process.argv[3] || DEFAULT_OUTPUT_DIR

  if (!fs.existsSync(inputPath)) {
    console.error(`Input file not found: ${inputPath}`)
    console.error(
      'Place kaikki.org-dictionary-English.jsonl.gz in tmp-dict/ or pass a custom path.',
    )
    process.exit(1)
  }

  console.log(`Compiling Wiktionary dictionary from: ${inputPath}`)
  console.log(`Output directory: ${outputDir}`)

  const startedAt = Date.now()
  const rawStream = fs.createReadStream(inputPath)
  const lineStream = inputPath.toLowerCase().endsWith('.gz')
    ? rawStream.pipe(zlib.createGunzip())
    : rawStream
  const rl = readline.createInterface({
    input: lineStream,
    crlfDelay: Infinity,
  })

  const shardMap = new Map()
  let linesProcessed = 0
  let skippedInvalidJson = 0

  for await (const line of rl) {
    linesProcessed += 1
    if (!line.trim()) continue
    if (linesProcessed % 250_000 === 0) {
      const mb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(0)
      console.log(`  processed ${linesProcessed.toLocaleString()} lines (RSS ${mb} MB)…`)
    }
    let entry
    try {
      entry = JSON.parse(line)
    } catch {
      skippedInvalidJson += 1
      continue
    }
    processKaikkiEntry(entry, shardMap)
  }

  fs.mkdirSync(outputDir, { recursive: true })
  // Clean stale shard binaries from prior builds.
  for (const name of fs.readdirSync(outputDir)) {
    if (name.endsWith('.bin')) {
      fs.unlinkSync(path.join(outputDir, name))
    }
  }

  const sortedPrefixes = Array.from(shardMap.keys()).sort()
  const manifestShards = {}
  let totalWords = 0
  let totalRedirects = 0
  let totalBytes = 0
  let largestShardBytes = 0
  let largestShardName = ''

  for (const prefix of sortedPrefixes) {
    const bucketMap = shardMap.get(prefix)
    const keys = Array.from(bucketMap.keys()).sort()
    const w = {}
    let shardWordCount = 0

    for (const key of keys) {
      const finalized = finalizeBucket(bucketMap.get(key))
      if (!finalized) continue
      w[key] = finalized
      shardWordCount += 1
      totalWords += 1
      if (finalized.r) totalRedirects += 1
    }

    if (shardWordCount === 0) continue
    const jsonBytes = Buffer.from(JSON.stringify({ w }), 'utf8')
    const gzBytes = zlib.gzipSync(jsonBytes, { level: 9 })
    const fileName = `${prefix}.bin`
    fs.writeFileSync(path.join(outputDir, fileName), gzBytes)

    manifestShards[prefix] = { bytes: gzBytes.length, words: shardWordCount }
    totalBytes += gzBytes.length
    if (gzBytes.length > largestShardBytes) {
      largestShardBytes = gzBytes.length
      largestShardName = fileName
    }
  }

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: 'English Wiktionary via Kaikki.org',
    license: 'CC-BY-SA 4.0 / GFDL',
    totalWords,
    totalRedirects,
    totalBytes,
    shards: manifestShards,
  }

  fs.writeFileSync(
    path.join(outputDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  )
  fs.writeFileSync(path.join(outputDir, 'LICENSE.txt'), buildLicenseText(), 'utf8')

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1)
  console.log('\nDictionary compilation complete:')
  console.log(`  Lines processed : ${linesProcessed.toLocaleString()} (bad JSON skipped: ${skippedInvalidJson})`)
  console.log(`  Total headwords : ${totalWords.toLocaleString()}`)
  console.log(`  Total redirects : ${totalRedirects.toLocaleString()}`)
  console.log(`  Shards written  : ${Object.keys(manifestShards).length}`)
  console.log(`  Largest shard   : ${largestShardName} (${(largestShardBytes / 1024).toFixed(1)} KB)`)
  console.log(`  Total size      : ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`)
  console.log(`  Elapsed         : ${elapsedSec}s`)
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Dictionary build failed:', err)
    process.exit(1)
  })
}
