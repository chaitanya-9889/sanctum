import { buildEpub3 } from '../converter/epubPackager'

const SAMPLE_DIAGRAM_SVG = `
<figure>
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 140" width="520" height="140" role="img" aria-label="Sanctum offline architecture diagram">
    <title>Sanctum Zero-Trust Offline Pipeline</title>
    <rect x="14" y="34" width="132" height="68" rx="10" fill="none" stroke="#1e293b" stroke-width="2.5" />
    <text x="80" y="64" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0f172a">Local File</text>
    <text x="80" y="84" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#334155">EPUB / PDF</text>

    <line x1="146" y1="68" x2="188" y2="68" stroke="#0f172a" stroke-width="2.5" />
    <polygon points="186,62 198,68 186,74" fill="#0f172a" />

    <rect x="198" y="34" width="132" height="68" rx="10" fill="none" stroke="#1e293b" stroke-width="2.5" />
    <text x="264" y="64" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0f172a">Sanitizer</text>
    <text x="264" y="84" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#334155">SHA-256 + DRM</text>

    <line x1="330" y1="68" x2="372" y2="68" stroke="#0f172a" stroke-width="2.5" />
    <polygon points="370,62 382,68 370,74" fill="#0f172a" />

    <rect x="382" y="34" width="124" height="68" rx="10" fill="none" stroke="#1e293b" stroke-width="2.5" />
    <text x="444" y="64" text-anchor="middle" font-family="sans-serif" font-size="13" font-weight="700" fill="#0f172a">OPFS Vault</text>
    <text x="444" y="84" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#334155">100% On-Device</text>
  </svg>
  <figcaption>Figure 1: Sanctum imports, checks, and stores books locally without a server. Tap the diagram to open the zoom lightbox.</figcaption>
</figure>
`.trim()

/**
 * Generates a compact, offline-only EPUB 3 sample book using buildEpub3 so
 * first-time visitors can test footnotes, Visual-Safe Dark Mode, image
 * lightbox, highlights, and vocabulary flashcards without uploading a file.
 */
export function createSampleBookFile(): File {
  const result = buildEpub3({
    title: 'Sanctum Quick Tour',
    author: 'Sanctum Guide',
    language: 'en',
    identifier: 'urn:sanctum:sample-quick-tour-v1',
    description:
      'A short offline tour showcasing Sanctum typography, sanitized footnotes, Visual-Safe Dark Mode, and study tools.',
    chapters: [
      {
        id: 'chapter-1',
        title: 'Welcome to Sanctum',
        blocks: [
          { type: 'h1', text: 'Welcome to Sanctum' },
          {
            type: 'p',
            text: 'Sanctum is a calm, offline-first library that keeps every book, highlight, and study card right on this device. No accounts, no tracking pixels, and no cloud uploads are ever required.',
          },
          {
            type: 'html',
            html: '<p>Tap the center of the page anytime to hide or show the reader bars. You can also try tapping this inline footnote reference<a epub:type="noteref" role="doc-noteref" href="#fn-offline"><sup>1</sup></a> to preview a sanitized popover without losing your place.</p>',
          },
          {
            type: 'blockquote',
            text: 'Select any unfamiliar word like “ephemeral” or “stochastic” to highlight it, attach a note, or save it directly to your SM-2 flashcard deck.',
          },
          {
            type: 'html',
            html: '<aside epub:type="footnote" role="doc-footnote" id="fn-offline"><p><strong>1.</strong> Sanctum runs DOMPurify over all book HTML, SVGs, and footnote popovers so untrusted scripts inside e-books never execute.</p></aside>',
          },
        ],
      },
      {
        id: 'chapter-2',
        title: 'Visual-Safe Dark Mode',
        blocks: [
          { type: 'h1', text: 'Visual-Safe Dark Mode' },
          {
            type: 'p',
            text: 'Technical books mix prose with crisp black-line diagrams, schematics, and mathematical figures. Instead of blindly inverting photographs, Sanctum places transparent diagrams on a gentle light matte when you read in Dark or Midnight mode.',
          },
          {
            type: 'html',
            html: SAMPLE_DIAGRAM_SVG,
          },
          {
            type: 'p',
            text: 'Open Aa Settings to switch between Dark, Midnight, Sepia, and Light themes, adjust font family and spacing, or toggle Visual-Safe Dark Mode on and off.',
          },
        ],
      },
      {
        id: 'chapter-3',
        title: 'Study, Search & Backups',
        blocks: [
          { type: 'h1', text: 'Study, Search & Backups' },
          {
            type: 'p',
            text: 'Every book you open automatically tracks your progress, moving from Want to Read into Reading as soon as you begin. When you finish, mark it Finished from the Tools menu.',
          },
          {
            type: 'p',
            text: 'From the library menu, explore Insights for reading speed and streaks, Study for spaced-repetition flashcards, Convert to rebuild PDFs or Markdown as reflowable EPUB 3 files, and Backup / Sync to export an AES-256-GCM encrypted .sanctum archive.',
          },
        ],
      },
    ],
  })

  const buffer = new ArrayBuffer(result.bytes.byteLength)
  new Uint8Array(buffer).set(result.bytes)
  return new File([buffer], 'sanctum-quick-tour.epub', {
    type: 'application/epub+zip',
  })
}
