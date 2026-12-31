# Sanctum Architecture

Sanctum is a 100% client-side, offline-first e-book library and reader website focused on Data Science and Cybersecurity literature. It runs entirely inside the browser with zero backend, zero CDN dependencies, and no installable web app manifest.

## Roadmap (Phases 1–4)

| Phase | Milestone | Status | Key Deliverables |
| --- | --- | --- | --- |
| **Phase 1** | Foundation & Offline Reader | **Completed** | Zero-trust sanitizer & DRM detector, SHA-256 dedup, OPFS + IndexedDB `bookBlobs` fallback, zero-copy local folder mounting, bulk importer, `foliate-js` reader, `pdfjs-dist` local-worker reader, lazy code-splitting, Vitest unit tests, offline SW caching (`manifest: false`). |
| **Phase 2** | Library Management, Typography & Study | **Completed (Sprint 2.2)** | `sanctum-db` v4 (`shelves`, `by-folderId`, `searchIndex`), filters/sorting, metadata & cover editor, 4 themes + typography + Visual-Safe Dark Mode, inline footnote popovers (`DOMPurify`), click-to-zoom image/SVG lightbox, CFI highlights/notes/bookmarks via `foliate-js` overlayer, PDF bookmarks/notes, Markdown (`.md`) export, in-book search, and `Ctrl+K` cross-library full-text search. |
| **Phase 3** | Client-Side Offline Converter | **Completed (Sprint 3.2)** | Worker-safe EPUB 3 packager (`fflate`, `mimetype` first & uncompressed), statistical PDF layout reconstruction engine in a dedicated module Web Worker, self-hosted zero-CDN Tesseract WASM OCR (`/ocr/`, Workbox `CacheFirst`, OPFS `ocr-models/` language pack store), Markdown (`marked`), DOCX (`mammoth`), & TXT importers, lazy `ConverterModal`, and zero-trust EPUB → Print-Ready PDF exporter (`@page` CSS + `sandbox="allow-same-origin allow-modals"` iframe) via lazy `EpubToPdfModal`. |
| **Phase 4** | Analytics, Crypto, OPDS & Study | **Completed (Sprint 4.2)** | `sanctum-db` v6 (`readingSessions`, `vocabulary`, `opdsCatalogs`), active-session WPM/streak/heatmap analytics (`src/analytics/`), personalized reader ETA, local TF-IDF + cosine similarity recommender with `sharedTerms`, non-extractable Web Crypto PBKDF2 (`600k`, `SHA-256`) + `AES-256-GCM` `.sanctum` encrypted backups (`src/security/encryptedBackup.ts`), OPDS 1.2/2.0 & Gutendex catalog browser (`src/opds/`), offline vocabulary builder + SM-2 spaced-repetition flashcards (`src/study/`), and portfolio `README.md`. |

## Module Boundaries

| Path | Responsibility | Notes |
| --- | --- | --- |
| `src/types/` | Domain contracts | `BookRecord`, `BookMetadataPatch`, `ShelfRecord`, `ReaderPreferences`, `AnnotationRecord`, `SearchChunk`, `SearchIndexEntry`, `PendingJumpTarget`, `MountedFolderRecord`, `ReadingProgress`, `ImportResult`, `FolderScanResult`, `analytics.ts`, `study.ts` (`VocabularyCardRecord`, `Sm2Rating`, `OpdsCatalogRecord`, `OpdsFeedPage`), and `fsa.ts`. |
| `src/security/` | Zero-trust validation & encrypted backups | `DOMPurify` helpers (`sanitizeText`, `sanitizeHtml`, `sanitizeSvg`), `sanitizeBookDocumentMarkup`, `detectDrm` via `fflate`, `computeSha256`, `encryptedBackup.ts` (PBKDF2 600k + AES-256-GCM `.sanctum` archive incl. `vocabulary` & validated `opdsCatalogs`), and lazy `BackupModal.tsx`. |
| `src/analytics/` | Reading telemetry, ETA & TF-IDF | `readingAnalytics.ts` (WPM clamping, streaks, 84-day heatmap, ETAs), `useReadingSession.ts` (active visibility/idle tracking), `tfidfRecommender.ts` (local TF-IDF + cosine similarity with `sharedTerms`), and lazy `AnalyticsModal.tsx`. |
| `src/opds/` | Public catalog browser (OPDS 1.2/2.0 & Gutendex) | `opdsParser.ts` (URL allowlist `https://` + loopback `http://`, Atom XML / OPDS 2.0 JSON / Gutendex JSON parsers + `DOMPurify`), `opdsClient.ts` (credentials-omitted user-initiated fetch, 250 MB download cap, revocable `blob:` thumbnails), and lazy `OpdsCatalogModal.tsx`. |
| `src/study/` | Offline vocabulary, sharded Wiktionary & SM-2 | `sm2.ts` (SuperMemo-2 scheduler, `1.3` ease floor, interval previews, deck stats), `offlineDictionary.ts` (custom JSON pack → sharded `/dict/<prefix>.bin` Wiktionary via `fflate.gunzipSync` + 24-shard LRU + `sanctum-dict-assets` preloader → 200+ term starter fallback), and lazy `VocabularyModal.tsx`. |
| `scripts/` | Offline dataset build tooling | `build-dictionary.mjs` (`npm run build:dict`): streaming pure-Node compiler converting Kaikki's English Wiktionary JSONL into gzipped 2-letter prefix `.bin` shards, `manifest.json`, and CC-BY-SA 4.0 / GFDL `LICENSE.txt` under `public/dict/`. |
| `src/storage/` | Persistence & import | `sanctum-db` v6 schema (`idb`), `BinaryStorage` (OPFS `books/` + IDB `bookBlobs` fallback), persistence & estimate helper, bulk `bookImporter`, and zero-copy `folderMount`. |
| `src/search/` | Full-text indexing & search | `searchEngine.ts` (pure multi-term matching, ranked snippets, safe React highlight ranges) and `textIndexer.ts` (bounded plain-text chunk extraction for EPUB/foliate and lazy `pdfjs-dist`). |
| `src/converter/` | Local converter, OCR & print PDF export | Worker-safe `types.ts`, `epubPackager.ts` (`fflate`), and `pdfLayoutAnalyzer.ts`; dedicated module Web Worker `converter.worker.ts`; lazy `pdfToEpub.ts`, `docToEpub.ts` (`marked`/`mammoth`/TXT), `ocrModelStorage.ts` (OPFS `ocr-models/` + IDB fallback), `pdfOcr.ts` (self-hosted `/ocr/` Tesseract WASM), `epubToPdf.ts` (`@page` print HTML + sandboxed iframe), lazy `ConverterModal.tsx`, and lazy `EpubToPdfModal.tsx`. |
| `src/reader/` | Format routing, study tools & rendering | Lazy `ReaderShell`, `EpubReader` (highlights/overlayer, footnote popovers, image/SVG lightbox, in-book search, Visual-Safe Dark Mode), `PdfReader` (comfort modes, page notes/bookmarks, in-book search), `foliatePdfStub.ts`, `readerStyles.ts`, `visualSafeDark.ts`, `ReaderSettingsDrawer.tsx`, `FootnotePopover.tsx`, `ImageLightbox.tsx`, `AnnotationsDrawer.tsx`, `InBookSearchDrawer.tsx`, and `markdownExport.ts`. |
| `src/library/` | Library management & UI | `LibraryView`, `libraryFilters.ts`, `MetadataEditorModal.tsx`, and `GlobalSearchModal.tsx` (`Ctrl+K` cross-library search + indexing progress). |
| `src/vendor/` | Vendored third-party code | `foliate-js/` tracked as plain files (excluded from ESLint) plus `foliate-js.d.ts` boundary declarations (`view.js` and `overlayer.js`). |

## IndexedDB Schema (`sanctum-db`, version 6)

Upgrade guards preserve all prior records cleanly (`oldVersion < 1`, `< 2`, `< 3`, `< 4`, `< 5`, `< 6`).

| Object Store | Key Path | Indexes | Contents |
| --- | --- | --- | --- |
| `books` | `id` | `by-hash` (unique on `sha256`), `by-folderId` (on `folderId`) | `BookRecord`: metadata, status, optional `finishedAt`, `storageType`, `folderId`, `relativePath`, `shelves`, `tags`, `seriesName`, `seriesIndex`, `description`, `estimatedMinutes`. |
| `progress` | `bookId` | — | `ReadingProgress`: bookId, format, cfi, location, page, totalPages, fraction (`0..1`), updatedAt. |
| `annotations` | `id` | `by-bookId` (on `bookId`) | `AnnotationRecord`: id, bookId, `type` (`'highlight' \| 'bookmark' \| 'note'`), optional `color` (`'amber' \| 'emerald' \| 'sky' \| 'rose'`), `cfi`, `page`, `chapterTitle`, `quote`, `note`, `createdAt`, `updatedAt`. |
| `settings` | `key` | — | `SettingRecord`: key, value (`readerPreferences`). |
| `bookBlobs` | `bookId` | — | Fallback binary payload `{ bookId, blob, updatedAt }` used automatically when OPFS is unavailable or throws `SecurityError` (managed imports only). |
| `mountedFolders` | `id` | — | `MountedFolderRecord`: id, name, `handle` (`FileSystemDirectoryHandle`), mountedAt, lastScannedAt, bookCount. |
| `shelves` | `id` | — | `ShelfRecord`: id, name, createdAt. |
| `searchIndex` | `bookId` | — | `SearchIndexEntry`: `bookId`, `updatedAt`, `chunkCount`, `chunks[]` (`{ index, label, href?, page?, text }`, capped at ~2 MB plain text per book). |
| `readingSessions` | `id` | `by-bookId` (on `bookId`), `by-dayKey` (on `dayKey`) | `ReadingSessionRecord`: `id`, `bookId`, `startedAt`, `endedAt`, `durationMs`, `progressDelta`, `wordsEstimate`, optional `wpm`, `dayKey` (`YYYY-MM-DD`). |
| `vocabulary` | `id` | `by-bookId` (on `bookId`), `by-nextReviewAt` (on `nextReviewAt`), `by-normalizedWord` (on `normalizedWord`) | `VocabularyCardRecord`: word, definition, optional partOfSpeech/context/book/cfi, and SM-2 state (`repetitions`, `intervalDays`, `easeFactor`, `lapses`, `nextReviewAt`). |
| `opdsCatalogs` | `id` | — | `OpdsCatalogRecord`: custom user-added OPDS 1.2/2.0 or Gutendex catalogs (validated `https://` or loopback `http://`). |

## Code-Splitting, Bundle Hygiene & Testing

- **Code-splitting:** `App.tsx` lazy-loads `ReaderShell`, `ConverterModal`, `EpubToPdfModal`, `AnalyticsModal`, `BackupModal`, `OpdsCatalogModal`, and `VocabularyModal`; `ReaderShell.tsx` lazy-loads `EpubReader`, `PdfReader`, `ConverterModal`, and `EpubToPdfModal` inside `<Suspense>` and dynamically imports `offlineDictionary.ts` / `sm2.ts` on word lookup; `bookImporter.ts`, `textIndexer.ts`, `pdfToEpub.ts`, and `pdfOcr.ts` dynamically import `pdfjs-dist` only when processing PDFs; `pdfOcr.ts` dynamically imports `tesseract.js` only when OCR runs; `docToEpub.ts` dynamically imports `marked` and `mammoth` only when converting Markdown/DOCX files.
- **Self-hosted offline OCR (`/ocr/`) & sharded dictionary (`/dict/`):** `vite.config.ts` serves and copies `worker.min.js` + the 3 `tesseract-core-*-lstm.wasm.js` files under `/ocr/` with CDN fallback defaults neutralized to `/ocr`. Workbox excludes `ocr/**`, `dict/**`, and `_headers` from initial precache (`globIgnores: ['ocr/**', 'dict/**', '_headers']`), caching `/ocr/` lazily (`CacheFirst`, `'sanctum-ocr-assets'`) and `/dict/` shards lazily or via 1-click preload (`CacheFirst`, `'sanctum-dict-assets'`, `maxEntries: 800`).
- **PDF.js deduplication:** `vite.config.ts` and `vitest.config.ts` intercept `./pdf.js` imported from `src/vendor/foliate-js/view.js` and route it to `src/reader/foliatePdfStub.ts`.
- **Automated testing:** Vitest (`vitest.config.ts`, `jsdom`, `VitePWA` excluded) runs `npm test` covering:
  - `src/security/sanitizer.test.ts`
  - `src/storage/folderMount.test.ts`
  - `src/library/libraryFilters.test.ts`
  - `src/reader/readerStyles.test.ts`
  - `src/reader/markdownExport.test.ts`
  - `src/search/searchEngine.test.ts`
  - `src/converter/epubPackager.test.ts`
  - `src/converter/pdfLayoutAnalyzer.test.ts`
  - `src/converter/docToEpub.test.ts`
  - `src/converter/epubToPdf.test.ts`
  - `src/converter/pdfOcr.test.ts`
  - `src/analytics/readingAnalytics.test.ts`
  - `src/analytics/tfidfRecommender.test.ts`
  - `src/security/encryptedBackup.test.ts`
  - `src/opds/opdsParser.test.ts`
  - `src/study/sm2.test.ts`
  - `src/study/offlineDictionary.test.ts`
  - `scripts/build-dictionary.test.ts`

## Diagrams

### 1. Offline Storage, Indexing & Import Pipeline

```mermaid
flowchart LR
    Input["File Input / Drag-and-Drop"] --> Ext["Validate Extension (.epub, .pdf, .mobi, .azw3, .fb2, .cbz)"]
    FolderInput["Mount Local Folder (read-only)"] --> Scan["Recursive Scan + Extension Filter"]
    Scan --> Hash["Compute SHA-256 (Web Crypto)"]
    Ext -->|Supported| Hash
    Hash --> Dedup{"In sanctum-db by-hash?"}
    Dedup -->|No| Drm{"EPUB DRM Check (fflate)"}
    Drm -->|Clear| Meta["Extract & Sanitize Metadata, Cover, Est. Time"]
    Meta --> Mode{"Source Mode?"}
    Mode -->|Folder Link| LinkRec["mountedFolders + BookRecord (Zero Binary Copy)"]
    Mode -->|Managed Import| Store["OPFS books/ (or IDB bookBlobs fallback) + BookRecord"]
    LinkRec --> Index["On-Demand textIndexer (<= 2 MB/book -> searchIndex)"]
    Store --> Index
    Index --> Search["GlobalSearchModal (Ctrl+K) + Safe Highlight Segments"]
```

### 2. Reader Study Tools & Security Boundary

```mermaid
flowchart TD
    Library["LibraryView / GlobalSearchModal"] --> Shell["Lazy ReaderShell (Annotations, Search, Settings, Status)"]
    Shell --> Router{"book.format"}
    Router -->|pdf| Pdf["Lazy PdfReader (Canvas + PDF Themes + Notes + Search)"]
    Pdf --> Worker["Bundled Local pdfjs-dist Worker (.mjs)"]
    Router -->|epub, mobi, azw3, fb2, cbz| Epub["Lazy EpubReader (foliate-js)"]
    Epub --> Policy["Security Boundary: CSP + Block Scripts + Sanitize Markup"]
    Policy --> Overlayer["Overlayer Highlights (CFI) + Selection Toolbar"]
    Policy --> Footnotes["FootnotePopover (DOMPurify sanitizeHtml)"]
    Policy --> Lightbox["ImageLightbox (DOMPurify sanitizeSvg data URI + Light Matte)"]
    Policy --> VisualSafe["visualSafeDark.ts (Alpha Sample -> Soft Matte, Zero Invert)"]
    Shell --> Export["markdownExport.ts (.md Blob Download, Immediately Revoked)"]
```

### 3. Client-Side Converter, Offline OCR & Print-Ready PDF Pipeline

```mermaid
flowchart LR
    Source["External File (.pdf, .md, .docx, .txt) or Library PDF"] --> Kind{"Input Format?"}
    Kind -->|".md / .markdown"| Marked["Lazy marked.parse"]
    Kind -->|".docx"| Mammoth["Lazy mammoth.convertToHtml"]
    Kind -->|".txt"| TxtSplit["Normalize + Chapter/Paragraph Split"]
    Marked --> Purify["DOMPurify sanitizeHtml"]
    Mammoth --> Purify
    Purify --> Xhtml["DOMParser -> XHTML XMLSerializer"]
    Xhtml --> Pack["epubPackager.ts (fflate, mimetype first, level 0)"]
    TxtSplit --> Pack
    Kind -->|".pdf (Digital)"| PdfExtract["Lazy pdfjs-dist Local Worker (spans + outline, cleanup in finally)"]
    Kind -->|".pdf (Scanned OCR)"| OcrModel["Self-Hosted /ocr/*.traineddata.gz or OPFS ocr-models/"]
    OcrModel --> OcrRun["pdfOcr.ts (Self-Hosted /ocr/ Tesseract WASM, CacheFirst)"]
    PdfExtract --> Worker["converter.worker.ts (Module Web Worker, AbortSignal cancel)"]
    OcrRun --> Worker
    Worker --> Margin["Strip Recurring Headers/Footers & Page Numbers"]
    Margin --> Cols["Detect 2-Column Gutter & Reading Order"]
    Cols --> Headings["Font-Size Mode + Outline Heading/Chapter Split"]
    Headings --> Para["Paragraph Rebuild & Hyphenation Repair + Scanned Check"]
    Para --> Pack
    Pack --> Output["Transfer ArrayBuffer -> Report + Save to Library / Download .epub"]
    EpubSrc["Library EPUB (OPFS or Folder Link)"] --> EpubPdf["epubToPdf.ts (DOMPurify + Inline Safe data: Images + Strip External URLs)"]
    EpubPdf --> PrintFrame["Hidden iframe sandbox='allow-same-origin allow-modals' (No Scripts) -> @page Vector PDF"]
```

### 4. Analytics, TF-IDF, Crypto Backup, OPDS & SM-2 Study Pipeline

```mermaid
flowchart LR
    Reader["ReaderShell (useReadingSession + Define Popover)"] --> Sessions["sanctum-db v6 readingSessions & vocabulary"]
    Sessions --> Stats["readingAnalytics.ts (Clamped WPM, Streaks, Heatmap, ETA)"]
    Stats --> Insights["Lazy AnalyticsModal (Pure CSS/Tailwind Charts)"]
    Sessions --> Sm2["sm2.ts + offlineDictionary.ts -> Lazy VocabularyModal"]
    Books["books + shelves + searchIndex"] --> Tfidf["tfidfRecommender.ts (Sublinear TF-IDF + Cosine Similarity)"]
    Tfidf --> Recs["Similar in Library (Match % + sharedTerms)"]
    Opds["User-Initiated OPDS / Gutendex (credentials: omit, blob: thumbs)"] --> OpdsParse["opdsParser.ts (URL Allowlist + DOMPurify)"]
    OpdsParse --> Import["importBookFiles (SHA-256 + DRM Check + OPFS)"]
    Vault["sanctum-db v6 + Managed OPFS/IDB (skip ocr-model-)"] --> Gzip["fflate.gzipSync"]
    Gzip --> Crypto["Web Crypto PBKDF2 (SHA-256, 600k, non-extractable) + AES-256-GCM"]
    Crypto --> Archive[".sanctum Encrypted Archive (BackupModal Export/Restore)"]
    Archive --> Verify["Authenticate GCM -> Zero-Trust sanitizeText + URL Allowlist -> Merge or Replace"]
```

## Security Notes

- Untrusted EPUB/book content passes through strict CSP, manifest script blocking (`detail.isScript -> detail.allow = false`), and `DOMPurify` (`sanitizeBookDocumentMarkup`, `sanitizeHtml`, `sanitizeSvg`, `sanitizeText`).
- Footnote popovers never spawn a second untrusted iframe; extracted footnote HTML is sanitized via `DOMPurify` before rendering.
- Inline SVGs opened in `ImageLightbox` are sanitized with `sanitizeSvg` and displayed inside an `<img>` via a `data:image/svg+xml` URL so no SVG script can execute.
- Cross-library and in-book search snippets render strictly as React `<span>`/`<mark>` segments (never `dangerouslySetInnerHTML`).
- `deleteBookRecords` and `deleteMountedFolderRecords` purge matching `annotations`, `progress`, and `searchIndex` records to leave zero orphaned data; unmounting folders never touches files on disk.
