import { describe, expect, it } from 'vitest'
import {
  BackupDecryptionError,
  BACKUP_MAGIC,
  BACKUP_VERSION,
  decryptBackupArchive,
  encryptBackupPayload,
  sanitizeRestoredAnnotation,
  sanitizeRestoredBook,
  sanitizeRestoredOpdsCatalog,
  sanitizeRestoredVocabularyCard,
  validateArchiveEnvelope,
  type BackupPayload,
} from './encryptedBackup'

function makeSamplePayload(): BackupPayload {
  return {
    version: BACKUP_VERSION,
    scope: 'metadata-and-notes',
    exportedAt: 1_700_000_000_000,
    books: [
      {
        id: 'book-1',
        sha256: 'abc123',
        title: 'Security Engineering <script>alert(1)</script>',
        author: 'Ross Anderson',
        format: 'pdf',
        fileSize: 1024,
        fileName: 'sec.pdf',
        mimeType: 'application/pdf',
        coverDataUrl: 'javascript:alert(2)',
        status: 'reading',
        addedAt: 1000,
        lastOpenedAt: 2000,
        tags: ['security', '<img src=x onerror=alert(3)>'],
        description: '<b>Classic</b> textbook',
      },
    ],
    annotations: [
      {
        id: 'ann-1',
        bookId: 'book-1',
        type: 'note',
        page: 12,
        quote: 'Threat model <script>evil()</script>',
        note: 'Review chapter 2',
        createdAt: 1000,
        updatedAt: 1000,
      },
    ],
    vocabulary: [
      {
        id: 'vocab-1',
        word: 'entropy <script>x</script>',
        normalizedWord: 'entropy',
        definition: 'Measure of <b>uncertainty</b> <img src=x onerror=alert(1)>',
        partOfSpeech: 'n.',
        contextSentence: 'Shannon entropy <script>y</script>',
        createdAt: 1000,
        updatedAt: 1000,
        repetitions: 1,
        intervalDays: 1,
        easeFactor: 2.5,
        lapses: 0,
        nextReviewAt: 2000,
      },
    ],
    opdsCatalogs: [
      {
        id: 'cat-safe',
        name: 'Calibre <script>z</script>',
        url: 'http://localhost:8080/opds',
        description: '<b>Home</b> server',
        kind: 'opds',
        createdAt: 1000,
      },
      {
        id: 'cat-evil',
        name: 'Evil',
        url: 'javascript:alert(1)',
        kind: 'opds',
        createdAt: 1000,
      },
      {
        id: 'cat-http',
        name: 'Insecure',
        url: 'http://remote.example/opds',
        kind: 'opds',
        createdAt: 1000,
      },
    ],
  }
}

describe('encryptedBackup (Web Crypto PBKDF2 + AES-256-GCM)', () => {
  it('round-trips encrypted payload with unique random salt and IV per export', async () => {
    const payload = makeSamplePayload()
    const archiveA = await encryptBackupPayload(payload, 'correct-horse-battery', 1000)
    const archiveB = await encryptBackupPayload(payload, 'correct-horse-battery', 1000)

    expect(archiveA.magic).toBe(BACKUP_MAGIC)
    expect(archiveA.kdf.name).toBe('PBKDF2')
    expect(archiveA.kdf.hash).toBe('SHA-256')
    expect(archiveA.cipher.name).toBe('AES-GCM')
    expect(archiveA.kdf.saltB64).not.toBe(archiveB.kdf.saltB64)
    expect(archiveA.cipher.ivB64).not.toBe(archiveB.cipher.ivB64)
    expect(archiveA.ciphertextB64).not.toBe(archiveB.ciphertextB64)

    const validated = validateArchiveEnvelope(JSON.parse(JSON.stringify(archiveA)))
    const restored = await decryptBackupArchive(validated, 'correct-horse-battery')
    expect(restored.books?.[0].id).toBe('book-1')
    expect(restored.annotations?.[0].note).toBe('Review chapter 2')
    expect(restored.vocabulary?.[0].id).toBe('vocab-1')
    expect(restored.opdsCatalogs?.length).toBe(3)
  })

  it('throws BackupDecryptionError for wrong passphrase or 1-byte tampered ciphertext', async () => {
    const archive = await encryptBackupPayload(makeSamplePayload(), 'right-passphrase', 1000)

    await expect(
      decryptBackupArchive(archive, 'wrong-passphrase'),
    ).rejects.toBeInstanceOf(BackupDecryptionError)

    // Flip 1 byte inside decoded ciphertext
    const rawBin = atob(archive.ciphertextB64)
    const bytes = new Uint8Array(rawBin.length)
    for (let i = 0; i < rawBin.length; i += 1) bytes[i] = rawBin.charCodeAt(i)
    bytes[Math.floor(bytes.length / 2)] ^= 0x01
    let tampered = ''
    for (let i = 0; i < bytes.length; i += 1) tampered += String.fromCharCode(bytes[i])
    const tamperedArchive = { ...archive, ciphertextB64: btoa(tampered) }

    await expect(
      decryptBackupArchive(tamperedArchive, 'right-passphrase'),
    ).rejects.toBeInstanceOf(BackupDecryptionError)
  })

  it('sanitizes untrusted HTML/script payloads and unsafe cover URLs on restore', () => {
    const payload = makeSamplePayload()
    const cleanBook = sanitizeRestoredBook(payload.books![0])
    expect(cleanBook.title).toBe('Security Engineering')
    expect(cleanBook.title).not.toContain('<script')
    expect(cleanBook.coverDataUrl).toBeNull()
    expect(cleanBook.tags).toEqual(['security'])
    expect(cleanBook.description).toBe('Classic textbook')

    const cleanAnn = sanitizeRestoredAnnotation(payload.annotations![0])
    expect(cleanAnn.quote).toBe('Threat model')
    expect(cleanAnn.quote).not.toContain('<script')

    const cleanVocab = sanitizeRestoredVocabularyCard(payload.vocabulary![0])
    expect(cleanVocab.word).toBe('entropy')
    expect(cleanVocab.definition).toBe('Measure of uncertainty')
    expect(cleanVocab.contextSentence).toBe('Shannon entropy')

    const safeCat = sanitizeRestoredOpdsCatalog(payload.opdsCatalogs![0])
    expect(safeCat).toMatchObject({
      name: 'Calibre',
      url: 'http://localhost:8080/opds',
      description: 'Home server',
      isBuiltIn: false,
    })
    expect(sanitizeRestoredOpdsCatalog(payload.opdsCatalogs![1])).toBeNull()
    expect(sanitizeRestoredOpdsCatalog(payload.opdsCatalogs![2])).toBeNull()
  })
})
