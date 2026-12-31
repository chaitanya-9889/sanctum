# Sanctum

A 100% client-side, offline-first e-book library, reader, format converter, and study suite for **Data Science** and **Cybersecurity** reading — delivered as a pure browser website with zero backend server, zero web app manifest, and zero external CDN runtime dependencies.

**Live Site:** [https://sanctum-vault.vercel.app](https://sanctum-vault.vercel.app)

## Feature Highlights

### Reading & Library
- **Multi-format offline reader:** Powered by vendored `foliate-js` (`EPUB`, `MOBI`, `AZW3`, `FB2`, `CBZ`) and a locally bundled `pdfjs-dist` Web Worker (`PDF`).
- **Two storage modes:** Managed library binaries live in the Origin Private File System (`OPFS` `books/` with automatic IndexedDB `bookBlobs` fallback), plus zero-copy read-only **Mounted Folders** via the File System Access API so existing folders stay untouched on disk.
- **Library organization & search:** Custom shelves, tags, series sorting, reading-time filters, in-browser metadata/cover editor, CFI highlights/notes/bookmarks, inline sanitized footnote popovers, click-to-zoom image/SVG lightbox, Visual-Safe Dark Mode, and `Ctrl+K` cross-library full-text search.
- **Offline format conversion & OCR:** Client-side PDF → EPUB 3, Markdown/DOCX/TXT → EPUB 3, self-hosted zero-CDN Tesseract WASM OCR (`/ocr/`, lazy `CacheFirst`), and print-ready EPUB → PDF export.
- **Public-domain OPDS 1.2 / 2.0 catalog browser:** User-initiated browsing for Gutendex (Project Gutenberg), OAPEN, Open Library, Standard Ebooks, custom HTTPS / `localhost` Calibre or Kavita feeds, and offline local `.xml`/`.json` feed files.

### Data Science Showcase
- **Statistical PDF → EPUB Layout Worker:** Runs in a dedicated ES module Web Worker (`src/converter/converter.worker.ts`) to strip repeating headers/footers (including recto/verso & fuzzy OCR drift), detect multi-column reading order, promote headings from character-weighted font-size mode histograms, repair cross-line hyphenation, and rebuild paragraphs (`src/converter/pdfLayoutAnalyzer.ts`).
- **Reading Analytics, WPM & ETA:** Active visibility + 90-second idle-guarded session tracking (`src/analytics/useReadingSession.ts`) feeds duration-weighted rolling WPM (clamped `80–900`), local calendar streaks, an 84-day activity heatmap, and personalized book completion ETAs (`src/analytics/readingAnalytics.ts`, lazy `AnalyticsModal`).
- **Local TF-IDF Recommender:** Sublinear TF-IDF + cosine similarity computed strictly on device across library metadata, shelves, tags, and indexed excerpts with explainable `sharedTerms` (`src/analytics/tfidfRecommender.ts`).
- **SM-2 Spaced Repetition & Sharded Offline Wiktionary:** SuperMemo-2 flashcard scheduling (`Again` / `Hard` / `Good` / `Easy`, `1.3` ease floor, lapse resets) paired with a 100% offline dictionary supporting custom JSON packs, a streaming-compiled sharded English Wiktionary dataset (`scripts/build-dictionary.mjs`, 2-letter gzipped `.bin` shards cached via Workbox `CacheFirst` `'sanctum-dict-assets'`, IPA, multi-sense picker, and cross-shard inflection redirects), and a 200+ term starter fallback (`src/study/`).

### Cybersecurity Showcase
- **Zero-Trust Markup & SVG Sanitization:** All untrusted book HTML, inline footnotes, Markdown/DOCX conversions, restored backups, OPDS metadata, and inline SVGs are sanitized through `DOMPurify` (`src/security/sanitizer.ts`). EPUB iframes reject manifest scripts (`detail.isScript -> detail.allow = false`).
- **Scriptless Sandboxed Print Export:** `epubToPdf.ts` strips external URLs, sanitizes chapters and inline SVGs, and prints solely inside `<iframe sandbox="allow-same-origin allow-modals">` (no `allow-scripts`).
- **Strict Production CSP & Hosting Safety:** `vite.config.ts` injects a production CSP keeping `script-src 'self' 'wasm-unsafe-eval'`, `img-src 'self' blob: data:`, `object-src 'none'`, and `form-action 'none'` hardened; remote OPDS images are fetched with `credentials: 'omit'` into revocable `blob:` URLs rather than loading external `<img>` origins directly.
- **EPUB DRM Detection & SHA-256 Deduplication:** `fflate` inspects archives for `META-INF/rights.xml` and non-standard `META-INF/encryption.xml` entries (failing closed on malformed XML), and `crypto.subtle.digest` deduplicates imports locally.
- **Encrypted `.sanctum` Backups:** Derives non-extractable `AES-256-GCM` keys via Web Crypto `PBKDF2` (`SHA-256`, `600,000` default iterations, random 16-byte salt & 12-byte IV), compresses payloads with `fflate.gzipSync`, validates GCM authentication before mutating IndexedDB/OPFS, sanitizes all restored fields, and rejects unsafe custom catalog URLs (`src/security/encryptedBackup.ts`).

## Tech Stack

| Layer | Technology |
| --- | --- |
| UI & Language | React 19, TypeScript (strict), Tailwind CSS v4, Lucide icons |
| Build & Offline SW | Vite, `vite-plugin-pwa` (`manifest: false`, `generateSW` offline caching) |
| Reader Engines | Vendored `foliate-js` (EPUB/MOBI/AZW3/FB2/CBZ), `pdfjs-dist` (local worker) |
| Storage | IndexedDB (`idb`, `sanctum-db` v6), OPFS (`books/`, `ocr-models/`), File System Access API |
| Security & Crypto | `DOMPurify`, Web Crypto API (`PBKDF2` + `AES-256-GCM` + `SHA-256`), `fflate` |
| Converter & OCR | Dedicated Web Worker, `marked`, `mammoth`, self-hosted `tesseract.js` WASM |
| Testing & Quality | Vitest (`jsdom`), ESLint (flat config), TypeScript project references |

## Local Setup

```powershell
npm install
npm run dev
```

Run tests, linting, and production build:

```powershell
npm test
npm run lint
npm run build
npm run preview
```

Optional: compile the full sharded offline English Wiktionary dictionary (`tmp-dict/kaikki.org-dictionary-English.jsonl.gz` → `public/dict/`):

```powershell
npm run build:dict
```

Dictionary data attribution: English Wiktionary contributors via [Kaikki.org](https://kaikki.org/dictionary/English/), dual-licensed under **CC-BY-SA 4.0 / GFDL** (see generated `public/dict/LICENSE.txt`).

## Architecture & Docs

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module boundaries, the `sanctum-db` v6 IndexedDB schema, Mermaid pipeline diagrams, code-splitting strategy, and security invariants.

## Static HTTPS Deployment

Sanctum builds to a completely static `dist/` folder and requires **HTTPS** (or `http://localhost`) for Web Crypto, OPFS, Service Worker offline caching, and the File System Access API.

- **Vercel:** Import the repository with build command `npm run build` and output directory `dist`.
- **Cloudflare Pages:** Connect the repository with build command `npm run build` and build output directory `dist` (keep `_headers` out of `workbox.globIgnores` precaching — already configured in `vite.config.ts`).
- **Recommended Response Headers:**
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Content-Security-Policy: frame-ancestors 'none'`
