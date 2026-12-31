# Sanctum — Project Context & Engineering Rules

Sanctum is a 100% client-side, offline-first e-book library and reader **website** (React + TypeScript + Vite) tailored for Data Science and Cybersecurity reading.

## Architecture Invariants
- **Website, not an installable app/PWA:** Zero backend server, no web app manifest (`manifest: false`), and no install prompt. Service Worker caching (`vite-plugin-pwa` with `registerType: 'autoUpdate'`, `injectRegister: 'script'`, `skipWaiting: true`, `clientsClaim: true`, and default `generateSW` strategy) exists solely for offline website availability.
- **Zero external runtime dependencies:** Never load workers, fonts, stylesheets, or scripts from CDNs. Bundle all workers locally (e.g., `pdfjs-dist/build/pdf.worker.min.mjs?url`) and rely on system font stacks or bundled local assets. Production CSP keeps `script-src 'self' 'wasm-unsafe-eval'`, `img-src 'self' blob: data:`, `object-src 'none'`, and `form-action 'none'` strictly hardened; `connect-src` additionally allows `'self' blob: data: https: http://localhost:* http://127.0.0.1:*` exclusively for explicit, user-initiated OPDS catalog `fetch()` requests (never background fetches on startup, and thumbnails are fetched as revocable `blob:` URLs — never remote `https://` URLs in `<img>`).
- **Vendored reader engine:** `src/vendor/foliate-js/` is vendored directly as normal repository files (without nested `.git`). Do not edit vendored code unless strictly necessary for security or compatibility; wrap it via `src/vendor/foliate-js.d.ts` and `src/reader/`. Intercept `./pdf.js` in `foliate-js/view.js` to `src/reader/foliatePdfStub.ts` in Vite/Vitest configs so the unused vendored PDF.js bundle is never emitted.
- **Lazy code-splitting:** Keep `ReaderShell`, `EpubReader`, `PdfReader`, `ConverterModal`, `EpubToPdfModal`, `AnalyticsModal`, `BackupModal`, `OpdsCatalogModal`, and `VocabularyModal` lazy-loaded via `React.lazy` / `Suspense`, dynamically import `pdfjs-dist` in `bookImporter.ts`, `textIndexer.ts`, `pdfToEpub.ts`, and `pdfOcr.ts` only when handling `.pdf` files, dynamically import `tesseract.js` only in `pdfOcr.ts`, and dynamically import `marked` / `mammoth` inside `docToEpub.ts`.

## Storage Rules
- **Managed binary storage (`src/storage/opfs.ts`):** Store managed imported book binaries in OPFS (`navigator.storage.getDirectory()` under `books/`). Automatically fall back to IndexedDB `bookBlobs` if OPFS is unavailable or throws `SecurityError` (or any storage access error during initialization/read/write).
- **Zero-copy mounted folders (`src/storage/folderMount.ts`):** Use the File System Access API strictly in `'read'` mode. Never copy folder-mounted book binaries (`storageType: 'folder'`) into OPFS or IndexedDB `bookBlobs`. Unmounting a folder or unlinking a folder-backed book removes only IndexedDB records and must **never** modify or delete files on disk. Request folder permissions (`requestPermission`) only from explicit user click handlers.
- **Structured data (`src/storage/db.ts`):** Store all structured data in IndexedDB via `idb` under database name `sanctum-db` (version 6, guarded with `oldVersion < 1`, `< 2`, `< 3`, `< 4`, `< 5`, and `< 6`):
  - `books` (`keyPath: 'id'`, indexes `by-hash` unique on `sha256` and `by-folderId` on `folderId`)
  - `progress` (`keyPath: 'bookId'`)
  - `annotations` (`keyPath: 'id'`, index `by-bookId` on `bookId` — stores `highlight`, `bookmark`, and `note` records for EPUB/foliate via `cfi` and PDF via `page`)
  - `settings` (`keyPath: 'key'` — stores `readerPreferences`, `ocrModelsIndex`, and `customDictionary`)
  - `bookBlobs` (`keyPath: 'bookId'` — skip `ocr-model-` prefixed keys when listing/clearing/backing up book binaries)
  - `mountedFolders` (`keyPath: 'id'`)
  - `shelves` (`keyPath: 'id'`)
  - `searchIndex` (`keyPath: 'bookId'` — plain-text search chunks capped at ~2 MB per book)
  - `readingSessions` (`keyPath: 'id'`, indexes `by-bookId` on `bookId` and `by-dayKey` on `dayKey`)
  - `vocabulary` (`keyPath: 'id'`, indexes `by-bookId`, `by-nextReviewAt`, and `by-normalizedWord`)
  - `opdsCatalogs` (`keyPath: 'id'`)
- Deleting a book or unmounting a folder must always purge matching `progress`, `annotations`, `bookBlobs`, `searchIndex`, and `readingSessions` records.
- **Persistence (`src/storage/persistence.ts`):** Request `navigator.storage.persist()` safely on startup and report `{ usage, quota, persisted, backend }` via `navigator.storage.estimate()`.

## Security & Visual Invariants (Zero Trust on Book Files)
- **Treat all imported and folder-linked book files as untrusted input.**
- **Sanitization (`src/security/sanitizer.ts`):** Sanitize all untrusted HTML, SVG, extracted metadata, and user-edited metadata (`title`, `author`, `seriesName`, `tags`, `description`, shelf names, annotation notes) via `DOMPurify` (`sanitizeText`, `sanitizeHtml`, `sanitizeSvg`).
- **No untrusted script execution:** EPUB/foliate iframes must never execute untrusted book scripts. Enforce a strict Content Security Policy and reject script manifest items via `book.transformTarget` `'load'` events (`detail.isScript` -> `detail.allow = false`).
- **Footnote popovers (`FootnotePopover.tsx`):** Strictly sanitize extracted footnote HTML via `sanitizeHtml` (`DOMPurify`); never spawn secondary untrusted iframes.
- **Image Lightbox (`ImageLightbox.tsx`):** Sanitize inline SVG snapshots via `sanitizeSvg` and render inside an `<img>` via `data:image/svg+xml` URL so no script can execute.
- **Search rendering (`GlobalSearchModal.tsx`, `InBookSearchDrawer.tsx`):** Render matched text snippets exclusively as React `<span>` / `<mark>` segments — never `dangerouslySetInnerHTML`.
- **Client-side EPUB 3 converter, offline OCR & print PDF (`src/converter/`):** Keep `epubPackager.ts` and `pdfLayoutAnalyzer.ts` strictly Worker-safe (zero `window` / `document` references). Always store `mimetype` (`application/epub+zip`) as the **first** ZIP entry uncompressed (`level: 0`). Sanitize Markdown/DOCX HTML via `DOMPurify` (`sanitizeHtml`) before XHTML serialization, and keep `sanitizeXhtmlFragment` + `escapeXml` active inside `epubPackager.ts`. Self-host Tesseract `worker.min.js` and `tesseract-core-*-lstm.wasm.js` locally under `/ocr/` via `vite.config.ts` (neutralizing CDN fallback strings to `/ocr`), keep `ocr/**` in `workbox.globIgnores` with `CacheFirst` runtime caching (`'sanctum-ocr-assets'`), and store user-imported `.traineddata` / `.traineddata.gz` packs in OPFS `ocr-models/` (IDB `bookBlobs` fallback). Always terminate `converter.worker.ts` and Tesseract workers on cancel/unmount, reset OCR canvas dimensions, clean up PDF pages and `loadingTask.destroy()` in `finally`, and revoke temporary `.epub`/`.html`/`Blob` URLs cleanly. For EPUB → PDF export (`epubToPdf.ts`), sanitize chapters via `sanitizeBookDocumentMarkup` and embedded SVGs via `sanitizeSvg`, strip external URLs, and print strictly inside a hidden iframe with `sandbox="allow-same-origin allow-modals"` (never `allow-scripts`).
- **DRM & Rights detection (`src/security/sanitizer.ts`):** Inspect EPUB archives with `fflate` before storing or linking. Skip files containing `META-INF/rights.xml` or `META-INF/encryption.xml` entries outside standard font obfuscation (`http://www.idpf.org/2008/embedding`, `http://ns.adobe.com/pdf/enc#RC`). Fail closed on malformed `encryption.xml`.
- **Visual-Safe Dark Mode (`src/reader/readerStyles.ts`, `src/reader/visualSafeDark.ts`):** Never apply `filter: invert()` to `<img>` or `<picture>` elements in EPUB dark/midnight themes; detect transparent diagrams/equations safely via offscreen canvas alpha sampling (`try/catch` for tainted canvases) and apply a soft light matte (`.sanctum-transparent-visual`).

## Coding Standards & Verification
- **Strict TypeScript:** No `any` in application code. Keep vendor declarations in `src/vendor/foliate-js.d.ts` and File System Access API types in `src/types/fsa.ts`.
- **ESLint:** Respect `erasableSyntaxOnly`, `verbatimModuleSyntax`, `noUnusedLocals`, and `noUnusedParameters`. Keep `src/vendor/**`, `dist/`, and `dev-dist/` excluded from ESLint.
- **Encrypted backups (`src/security/encryptedBackup.ts`):** Always derive non-extractable AES-256-GCM keys via Web Crypto `PBKDF2` (`SHA-256`, `600_000` iterations default, 16-byte random salt, 12-byte random IV). Never persist or log passphrases. Never mutate IndexedDB/OPFS before GCM decryption and envelope validation succeed, sanitize all restored text fields (`books`, `shelves`, `annotations`, `vocabulary`) with `sanitizeText`, validate restored `opdsCatalogs` URLs via `validateCatalogUrl` (`https://` or loopback `http://`), and preserve `ocr-model-` blobs on replace.
- **Offline Vocabulary & Sharded Wiktionary (`src/study/`, `scripts/build-dictionary.mjs`):** Keep `dict/**` in `workbox.globIgnores` with a `CacheFirst` runtime caching rule (`'sanctum-dict-assets'`, `maxEntries: 800`), never bloating initial precache. Compile Kaikki's English Wiktionary JSONL via `npm run build:dict` into gzipped `.bin` 2-letter prefix shards (`public/dict/<prefix>.bin`, `manifest.json`, `LICENSE.txt` with CC-BY-SA 4.0 / GFDL attribution). Use `fflate.gunzipSync` + a 24-shard LRU cache + in-flight dedup in `offlineDictionary.ts`, falling back cleanly from custom `.json` packs → sharded Wiktionary → built-in starter dictionary.
- **Modular layout:**
  - `src/types/` — Shared domain interfaces, analytics types (`analytics.ts`), study/OPDS types (`study.ts`), annotation/search types, preferences, and FSA types.
  - `src/security/` — Zero-trust helpers (`DOMPurify` sanitizers, DRM detection, SHA-256 hashing), encrypted backup engine (`encryptedBackup.ts`), and lazy `BackupModal.tsx`.
  - `src/analytics/` — Local reading telemetry (`readingAnalytics.ts`, `useReadingSession.ts`), TF-IDF cosine similarity recommender (`tfidfRecommender.ts`), and lazy `AnalyticsModal.tsx`.
  - `src/opds/` — OPDS 1.2/2.0 & Gutendex parsers (`opdsParser.ts`), credentials-omitted client (`opdsClient.ts`), and lazy `OpdsCatalogModal.tsx`.
  - `src/study/` — SM-2 spaced-repetition scheduler (`sm2.ts`), sharded Wiktionary + curated starter + custom JSON dictionary engine (`offlineDictionary.ts`), and lazy `VocabularyModal.tsx`.
  - `src/storage/` — IndexedDB (`sanctum-db` v6), OPFS + `bookBlobs` abstraction, persistence checks, bulk importer, and zero-copy folder mounting.
  - `src/search/` — Pure search/snippet engine (`searchEngine.ts`) and bounded plain-text indexer (`textIndexer.ts`).
  - `src/converter/` — Worker-safe EPUB 3 packager (`epubPackager.ts`), statistical PDF layout engine (`pdfLayoutAnalyzer.ts`), module worker (`converter.worker.ts`), orchestrators (`pdfToEpub.ts`, `docToEpub.ts`), offline OCR (`ocrModelStorage.ts`, `pdfOcr.ts`), print-ready PDF exporter (`epubToPdf.ts`), and lazy `ConverterModal.tsx` / `EpubToPdfModal.tsx`.
  - `src/reader/` — Lazy format router (`ReaderShell`), `EpubReader`, `PdfReader`, `foliatePdfStub.ts`, `readerStyles.ts`, `visualSafeDark.ts`, `ReaderSettingsDrawer.tsx`, `FootnotePopover.tsx`, `ImageLightbox.tsx`, `AnnotationsDrawer.tsx`, `InBookSearchDrawer.tsx`, and `markdownExport.ts`.
  - `src/library/` — `LibraryView`, `libraryFilters.ts`, `MetadataEditorModal.tsx`, and `GlobalSearchModal.tsx`.
- **Testing & checks:**
  - `npm test` — Deterministic Vitest unit tests (`vitest.config.ts`, `jsdom`, `VitePWA` excluded).
  - `npm run test:watch` — Vitest watch mode.
  - `npm run lint` — ESLint check.
  - `npm run build` — `tsc -b && vite build` including offline SW generation.
- **Resource hygiene:** Always revoke created Object URLs (including immediately after Markdown downloads), disconnect listeners/observers (pruning detached chapter documents in `EpubReader`), run `page.cleanup()` in `finally` for PDF renders/indexing, and destroy `foliate-js` views and `pdfjs-dist` loading/render tasks on unmount.

## Windows & Git Hygiene
- Use Windows PowerShell 5.1-friendly commands (`;`, `Get-ChildItem`, `Remove-Item`); avoid POSIX-only idioms (`rm -rf`, `grep`, `&&`).
- Never log, modify, or commit `.env*` files, private keys/certificates (`*.key`, `*.pem`, `*.pfx`, `*.p12`, `*.jks`, `*.keystore`), build artifacts (`dist/`, `dev-dist/`), or personal book binaries (`*.epub`, `*.pdf`, `*.mobi`, `*.azw3`, `*.cbz`, `*.fb2`).
