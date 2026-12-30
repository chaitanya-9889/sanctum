# Sanctum Architecture

Sanctum is a 100% client-side, offline-first e-book library and reader website focused on Data Science and Cybersecurity literature. It runs entirely inside the browser with zero backend, zero CDN dependencies, and no installable web app manifest.

## Roadmap (Phases 1–4)

| Phase | Milestone | Status | Key Deliverables |
| --- | --- | --- | --- |
| **Phase 1** | Foundation & Offline Reader | **Completed** | Zero-trust sanitizer & DRM detector, SHA-256 dedup, OPFS + IndexedDB `bookBlobs` fallback, zero-copy local folder mounting, bulk importer, `foliate-js` reader, `pdfjs-dist` local-worker reader, lazy code-splitting, Vitest unit tests, offline SW caching (`manifest: false`). |
| **Phase 2** | Library Management, Typography & Study | **Sprint 2.1 (Current)** | `sanctum-db` v3 (`shelves` store + `by-folderId` index), status/shelf/tag/reading-time filters & sorting, in-browser metadata & canvas-compressed cover editor, reading-time estimation, 4 reading themes (`dark`, `sepia`, `light`, `midnight`), local font/typography controls, Visual-Safe Dark Mode (transparent diagram/SVG matte, zero photo inversion), PDF display modes + 1-click Original Colors, `foliate-js` PDF stub eliminating duplicate PDF.js bundle weight. |
| **Phase 3** | Knowledge Graph & Vault Portability | Planned | Persistent highlights, margin notes, bookmarks, in-book search, encrypted or plain JSON export/import of annotations and reading stats, backup/restore for metadata without leaving the browser. |
| **Phase 4** | Power Reader Workflows | Planned | Keyboard-first command palette, PDF text layer & outline navigation, split-pane reference notes, cross-book annotation search, performance tuning for very large technical PDFs and EPUBs. |

## Module Boundaries

| Path | Responsibility | Notes |
| --- | --- | --- |
| `src/types/` | Domain contracts | `BookFormat`, `BookStatus`, `BookStorageType`, `BookRecord`, `BookMetadataPatch`, `ShelfRecord`, `ReaderPreferences`, `MountedFolderRecord`, `ReadingProgress`, `ImportResult`, `FolderScanResult`, plus strict File System Access API types (`fsa.ts`). |
| `src/security/` | Zero-trust validation | `DOMPurify` helpers (`sanitizeText`, `sanitizeHtml`), `sanitizeBookDocumentMarkup`, `detectDrm` via `fflate`, `computeSha256` via Web Crypto. |
| `src/storage/` | Persistence & import | `sanctum-db` v3 schema (`idb`), `BinaryStorage` (OPFS `books/` + IDB `bookBlobs` fallback), persistence & estimate helper, bulk `bookImporter` (with `estimateReadingMinutes`), and zero-copy `folderMount`. |
| `src/reader/` | Format routing, styling & rendering | Lazy-loaded `ReaderShell`, `EpubReader` (`foliate-js` wrapper with detached-doc pruning), `PdfReader` (`pdfjs-dist` local worker + comfort/original modes + guaranteed `page.cleanup()`), `foliatePdfStub.ts` (prevents bundling vendored PDF.js), `readerStyles.ts`, `visualSafeDark.ts`, and `ReaderSettingsDrawer.tsx`. |
| `src/library/` | Library management & UI | `LibraryView` (status tabs, shelves, tags, reading-time buckets, sorting, search, mounted folders bar, `Linked` badges, unlink/delete), `libraryFilters.ts`, and `MetadataEditorModal.tsx` (metadata + canvas-compressed cover editor). |
| `src/vendor/` | Vendored third-party code | `foliate-js/` tracked as plain files (excluded from ESLint) plus minimal `foliate-js.d.ts` boundary declarations. |

## IndexedDB Schema (`sanctum-db`, version 3)

Upgrade guards preserve all v1 and v2 records cleanly (`oldVersion < 1`, `oldVersion < 2`, `oldVersion < 3`).

| Object Store | Key Path | Indexes | Contents |
| --- | --- | --- | --- |
| `books` | `id` | `by-hash` (unique on `sha256`), `by-folderId` (on `folderId`) | `BookRecord`: id, sha256, title, author, format, fileSize, fileName, mimeType, coverDataUrl, status, addedAt, lastOpenedAt, optional `finishedAt`, `storageType`, `folderId`, `relativePath`, `shelves`, `tags`, `seriesName`, `seriesIndex`, `description`, `estimatedMinutes`. |
| `progress` | `bookId` | — | `ReadingProgress`: bookId, format, cfi, location, page, totalPages, fraction (`0..1`), updatedAt. |
| `annotations` | `id` | `by-bookId` (on `bookId`) | `AnnotationRecord`: id, bookId, locator (CFI/page), quote, note, color, createdAt, updatedAt. |
| `settings` | `key` | — | `SettingRecord`: key, value (including `readerPreferences`). |
| `bookBlobs` | `bookId` | — | Fallback binary payload `{ bookId, blob, updatedAt }` used automatically when OPFS is unavailable or throws `SecurityError` (managed imports only). |
| `mountedFolders` | `id` | — | `MountedFolderRecord`: id, name, `handle` (`FileSystemDirectoryHandle`), mountedAt, lastScannedAt, bookCount. |
| `shelves` | `id` | — | `ShelfRecord`: id, name, createdAt. |

## Code-Splitting, Bundle Hygiene & Testing

- **Code-splitting:** `App.tsx` lazy-loads `ReaderShell`; `ReaderShell.tsx` lazy-loads `EpubReader` and `PdfReader` inside `<Suspense>` boundaries; `bookImporter.ts` dynamically imports `pdfjs-dist` only when a `.pdf` file is processed.
- **PDF.js deduplication:** `vite.config.ts` and `vitest.config.ts` alias `src/vendor/foliate-js/pdf.js` to `src/reader/foliatePdfStub.ts`, preventing Vite from bundling or precaching the unused vendored PDF.js v5 copy alongside the app's `pdfjs-dist` v6.
- **Automated testing:** Vitest (`vitest.config.ts` with `jsdom`, excluding `VitePWA`) runs unit tests via `npm test` covering `src/security/sanitizer.test.ts`, `src/storage/folderMount.test.ts`, `src/library/libraryFilters.test.ts`, and `src/reader/readerStyles.test.ts`.

## Offline Caching Strategy

- `vite-plugin-pwa` runs with `registerType: 'autoUpdate'`, `manifest: false`, `injectRegister: 'script'`, and the default `generateSW` strategy (`skipWaiting: true`, `clientsClaim: true`, `cleanupOutdatedCaches: true`).
- Workbox precaches local JS, CSS, HTML, SVG, MJS worker, and WASM bundles so repeat visits work completely offline without exposing an install prompt or web app manifest.

## Diagrams

### 1. Offline Storage & Import Pipeline

```mermaid
flowchart LR
    Input["File Input or Drag-and-Drop"] --> Ext["Validate Extension (.epub, .pdf, .mobi, .azw3, .fb2, .cbz)"]
    FolderInput["Mount Local Folder (showDirectoryPicker read-only)"] --> Scan["Recursive Scan + Extension Filter"]
    Scan --> Hash["Compute SHA-256 (Web Crypto)"]
    Ext -->|Unsupported| SkipExt["Report Unsupported File"]
    Ext -->|Supported| Hash
    Hash --> Dedup{"Exists in sanctum-db by-hash?"}
    Dedup -->|Yes| SkipDup["Report Duplicate Skipped"]
    Dedup -->|No| Drm{"EPUB DRM Check (fflate: rights.xml / encryption.xml)"}
    Drm -->|Protected| SkipDrm["Report DRM Skipped"]
    Drm -->|Clear| Meta["Extract & Sanitize Metadata, Cover, Est. Reading Time"]
    Meta --> Mode{"Source Mode?"}
    Mode -->|Zero-Copy Folder| Handle["Store DirectoryHandle in mountedFolders (No Binary Copy)"]
    Handle --> LinkRec["Save BookRecord (storageType: folder, folderId, relativePath)"]
    Mode -->|Managed Import| Store{"OPFS Available?"}
    Store -->|Yes| Opfs["Write Binary to OPFS books/"]
    Store -->|No / SecurityError| IdbBlob["Fallback: Write to IndexedDB bookBlobs"]
    Opfs --> ManagedRec["Save BookRecord (storageType: managed)"]
    IdbBlob --> ManagedRec
    LinkRec --> UI["LibraryView (Filters, Shelves, Tags, Metadata Editor)"]
    ManagedRec --> UI
```

### 2. Reader Styling, Visual-Safe Dark Mode & Security Boundary

```mermaid
flowchart TD
    Library["LibraryView (User Opens Book)"] --> Shell["Lazy ReaderShell (Error Boundary + Settings + Status)"]
    Shell --> Prefs["Load/Persist ReaderPreferences (sanctum-db settings)"]
    Shell --> Source{"book.storageType"}
    Source -->|folder| Disk["readMountedBookFile (queryPermission / Grant Access click)"]
    Source -->|managed| Binary["BinaryStorage.read (OPFS / bookBlobs)"]
    Disk --> Router{"Format Router (book.format)"}
    Binary --> Router

    Router -->|pdf| Pdf["Lazy PdfReader (Canvas + DPR + PDF Display Modes)"]
    Pdf --> Worker["Bundled Local pdfjs-dist Web Worker (.mjs)"]
    Pdf --> PdfState["Persisted Page & Fraction (sanctum-db progress)"]

    Router -->|epub, mobi, azw3, fb2, cbz| Epub["Lazy EpubReader (foliate-js custom element)"]
    Epub --> Policy["Security Boundary: CSP + Block Script Manifest Items"]
    Policy --> Frame["Sandboxed Book Iframe (allow-same-origin allow-scripts + CSP)"]
    Prefs --> Styles["buildReaderCss (4 Themes, System Fonts, Flow, Hyphenation)"]
    Styles --> Frame
    Frame --> VisualSafe["visualSafeDark.ts (Canvas Alpha Check -> Light Matte, Never Invert Photos)"]
    Epub --> EpubState["Debounced CFI & Fraction (sanctum-db progress)"]
```

## Security Notes

- `foliate-js` assigns `sandbox="allow-same-origin allow-scripts"` to EPUB iframes due to a WebKit event-handling workaround (WebKit Bug 218086). Because `allow-scripts` is present, **Content Security Policy** and **manifest script blocking** (`transformTarget` `'load'` listener setting `detail.allow = false` when `detail.isScript` is true) are enforced together so untrusted book scripts never run.
- All extracted and user-edited metadata strings, shelf names, tags, TOC labels, and rendered HTML fragments pass through `DOMPurify` before display.
- `detectDrm` allows standard EPUB font obfuscation (`http://www.idpf.org/2008/embedding` and `http://ns.adobe.com/pdf/enc#RC`) while skipping DRM-encrypted archives cleanly and failing closed on malformed XML.
- Visual-Safe Dark Mode samples `<img>` alpha channels inside a `try/catch` (tainted-canvas safe) and leaves opaque photographs untouched with zero `filter: invert()`.
- Folder mounting requests strictly `'read'` mode; unmounting a folder or unlinking a book removes only Sanctum's IndexedDB entries and never modifies or deletes files on disk.
