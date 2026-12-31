# Sanctum Architecture

Sanctum is a 100% client-side, offline-first e-book library and reader website focused on Data Science and Cybersecurity literature. It runs entirely inside the browser with zero backend, zero CDN dependencies, and no installable web app manifest.

## Roadmap (Phases 1–4)

| Phase | Milestone | Status | Key Deliverables |
| --- | --- | --- | --- |
| **Phase 1** | Foundation & Offline Reader | **Completed** | Zero-trust sanitizer & DRM detector, SHA-256 dedup, OPFS + IndexedDB `bookBlobs` fallback, zero-copy local folder mounting, bulk importer, `foliate-js` reader, `pdfjs-dist` local-worker reader, lazy code-splitting, Vitest unit tests, offline SW caching (`manifest: false`). |
| **Phase 2** | Library Management, Typography & Study | **Completed (Sprint 2.2)** | `sanctum-db` v4 (`shelves`, `by-folderId`, `searchIndex`), filters/sorting, metadata & cover editor, 4 themes + typography + Visual-Safe Dark Mode, inline footnote popovers (`DOMPurify`), click-to-zoom image/SVG lightbox, CFI highlights/notes/bookmarks via `foliate-js` overlayer, PDF bookmarks/notes, Markdown (`.md`) export, in-book search, and `Ctrl+K` cross-library full-text search. |
| **Phase 3** | Knowledge Graph & Vault Portability | Planned | Cross-book knowledge graph, topic analytics for Data Science & Cybersecurity domains, encrypted or plain JSON vault export/import, backup/restore for metadata and annotations without leaving the browser. |
| **Phase 4** | Power Reader Workflows | Planned | Keyboard-first command palette, PDF text selection layer & outline navigation, split-pane reference notes, performance tuning for very large technical PDFs and EPUBs. |

## Module Boundaries

| Path | Responsibility | Notes |
| --- | --- | --- |
| `src/types/` | Domain contracts | `BookRecord`, `BookMetadataPatch`, `ShelfRecord`, `ReaderPreferences`, `AnnotationRecord`, `SearchChunk`, `SearchIndexEntry`, `PendingJumpTarget`, `MountedFolderRecord`, `ReadingProgress`, `ImportResult`, `FolderScanResult`, and `fsa.ts`. |
| `src/security/` | Zero-trust validation | `DOMPurify` helpers (`sanitizeText`, `sanitizeHtml`, `sanitizeSvg`), `sanitizeBookDocumentMarkup`, `detectDrm` via `fflate`, `computeSha256` via Web Crypto. |
| `src/storage/` | Persistence & import | `sanctum-db` v4 schema (`idb`), `BinaryStorage` (OPFS `books/` + IDB `bookBlobs` fallback), persistence & estimate helper, bulk `bookImporter`, and zero-copy `folderMount`. |
| `src/search/` | Full-text indexing & search | `searchEngine.ts` (pure multi-term matching, ranked snippets, safe React highlight ranges) and `textIndexer.ts` (bounded plain-text chunk extraction for EPUB/foliate and lazy `pdfjs-dist`). |
| `src/reader/` | Format routing, study tools & rendering | Lazy `ReaderShell`, `EpubReader` (highlights/overlayer, footnote popovers, image/SVG lightbox, in-book search, Visual-Safe Dark Mode), `PdfReader` (comfort modes, page notes/bookmarks, in-book search), `foliatePdfStub.ts`, `readerStyles.ts`, `visualSafeDark.ts`, `ReaderSettingsDrawer.tsx`, `FootnotePopover.tsx`, `ImageLightbox.tsx`, `AnnotationsDrawer.tsx`, `InBookSearchDrawer.tsx`, and `markdownExport.ts`. |
| `src/library/` | Library management & UI | `LibraryView`, `libraryFilters.ts`, `MetadataEditorModal.tsx`, and `GlobalSearchModal.tsx` (`Ctrl+K` cross-library search + indexing progress). |
| `src/vendor/` | Vendored third-party code | `foliate-js/` tracked as plain files (excluded from ESLint) plus `foliate-js.d.ts` boundary declarations (`view.js` and `overlayer.js`). |

## IndexedDB Schema (`sanctum-db`, version 4)

Upgrade guards preserve all prior records cleanly (`oldVersion < 1`, `< 2`, `< 3`, `< 4`).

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

## Code-Splitting, Bundle Hygiene & Testing

- **Code-splitting:** `App.tsx` lazy-loads `ReaderShell`; `ReaderShell.tsx` lazy-loads `EpubReader` and `PdfReader` inside `<Suspense>`; `bookImporter.ts` and `textIndexer.ts` dynamically import `pdfjs-dist` only when processing PDFs.
- **PDF.js deduplication:** `vite.config.ts` and `vitest.config.ts` intercept `./pdf.js` imported from `src/vendor/foliate-js/view.js` and route it to `src/reader/foliatePdfStub.ts`.
- **Automated testing:** Vitest (`vitest.config.ts`, `jsdom`, `VitePWA` excluded) runs `npm test` covering:
  - `src/security/sanitizer.test.ts`
  - `src/storage/folderMount.test.ts`
  - `src/library/libraryFilters.test.ts`
  - `src/reader/readerStyles.test.ts`
  - `src/reader/markdownExport.test.ts`
  - `src/search/searchEngine.test.ts`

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

## Security Notes

- Untrusted EPUB/book content passes through strict CSP, manifest script blocking (`detail.isScript -> detail.allow = false`), and `DOMPurify` (`sanitizeBookDocumentMarkup`, `sanitizeHtml`, `sanitizeSvg`, `sanitizeText`).
- Footnote popovers never spawn a second untrusted iframe; extracted footnote HTML is sanitized via `DOMPurify` before rendering.
- Inline SVGs opened in `ImageLightbox` are sanitized with `sanitizeSvg` and displayed inside an `<img>` via a `data:image/svg+xml` URL so no SVG script can execute.
- Cross-library and in-book search snippets render strictly as React `<span>`/`<mark>` segments (never `dangerouslySetInnerHTML`).
- `deleteBookRecords` and `deleteMountedFolderRecords` purge matching `annotations`, `progress`, and `searchIndex` records to leave zero orphaned data; unmounting folders never touches files on disk.
