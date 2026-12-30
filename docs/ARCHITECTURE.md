# Sanctum Architecture

Sanctum is a 100% client-side, offline-first e-book library and reader website focused on Data Science and Cybersecurity literature. It runs entirely inside the browser with zero backend, zero CDN dependencies, and no installable web app manifest.

## Roadmap (Phases 1–4)

| Phase | Milestone | Status | Key Deliverables |
| --- | --- | --- | --- |
| **Phase 1** | Foundation & Offline Reader | **Sprint 1.1 (Current)** | Zero-trust sanitizer & DRM detector, SHA-256 dedup, OPFS + IndexedDB `bookBlobs` fallback, `sanctum-db` v1 schema, bulk importer, `foliate-js` reader (EPUB/MOBI/AZW3/FB2/CBZ), `pdfjs-dist` local-worker reader, offline website SW caching (`manifest: false`). |
| **Phase 2** | Study & Annotation Engine | Planned | Persistent highlights, margin notes, bookmarks, code-block/equation ergonomics, in-book full-text search, reading themes (dark/sepia/light), typography controls, and `books` status workflows (`want_to_read`, `reading`, `paused`, `finished`). |
| **Phase 3** | Knowledge Graph & Vault Portability | Planned | Topic tagging for Data Science & Cybersecurity domains, collections/reading lists, encrypted or plain JSON export/import of annotations and reading stats, backup/restore for metadata without leaving the browser. |
| **Phase 4** | Power Reader Workflows | Planned | Keyboard-first command palette, PDF text layer & outline navigation, split-pane reference notes, cross-book annotation search, performance tuning for very large technical PDFs and EPUBs. |

## Module Boundaries

| Path | Responsibility | Notes |
| --- | --- | --- |
| `src/types/` | Domain contracts | `BookFormat`, `BookStatus`, `BookRecord`, `ReadingProgress`, `AnnotationRecord`, `SettingRecord`, `ImportResult`. |
| `src/security/` | Zero-trust validation | `DOMPurify` helpers (`sanitizeText`, `sanitizeHtml`), `detectDrm` via `fflate`, `computeSha256` via Web Crypto. |
| `src/storage/` | Persistence & import | `sanctum-db` schema (`idb`), `BinaryStorage` (OPFS `books/` + IDB `bookBlobs` fallback), `navigator.storage.persist()` & estimate helper, bulk `bookImporter`. |
| `src/reader/` | Format routing & rendering | `ReaderShell` (router + error boundary + top bar), `EpubReader` (`foliate-js` wrapper), `PdfReader` (`pdfjs-dist` local worker canvas renderer). |
| `src/library/` | Library UI | `LibraryView` with header, storage pill, drag-and-drop import zone, status toast/notifications, responsive card grid, delete flow. |
| `src/vendor/` | Vendored third-party code | `foliate-js/` tracked as plain files (excluded from ESLint) plus minimal `foliate-js.d.ts` boundary declarations. |

## IndexedDB Schema (`sanctum-db`, version 1)

| Object Store | Key Path | Indexes | Contents |
| --- | --- | --- | --- |
| `books` | `id` | `by-hash` (unique on `sha256`) | `BookRecord`: id, sha256, title, author, format, fileSize, fileName, coverDataUrl, status, addedAt, lastOpenedAt. |
| `progress` | `bookId` | — | `ReadingProgress`: bookId, format, cfi, location, page, totalPages, fraction (`0..1`), updatedAt. |
| `annotations` | `id` | `by-bookId` (on `bookId`) | `AnnotationRecord`: id, bookId, locator (CFI/page), quote, note, color, createdAt, updatedAt. |
| `settings` | `key` | — | `SettingRecord`: key, value (reader theme, font scale, future preferences). |
| `bookBlobs` | `bookId` | — | Fallback binary payload `{ bookId, blob, updatedAt }` used automatically when OPFS is unavailable or throws `SecurityError`. |

## Offline Caching Strategy

- `vite-plugin-pwa` runs with `registerType: 'autoUpdate'`, `manifest: false`, and the default `generateSW` strategy.
- Workbox precaches local JS, CSS, HTML, SVG, and MJS worker bundles so repeat visits work completely offline without exposing an install prompt or web app manifest.

## Diagrams

### 1. Offline Storage & Import Pipeline

```mermaid
flowchart LR
    Input["File Input or Drag-and-Drop"] --> Ext["Validate Extension (.epub, .pdf, .mobi, .azw3, .fb2, .cbz)"]
    Ext -->|Unsupported| SkipExt["Report Unsupported File"]
    Ext -->|Supported| Hash["Compute SHA-256 (Web Crypto)"]
    Hash --> Dedup{"Exists in sanctum-db by-hash?"}
    Dedup -->|Yes| SkipDup["Report Duplicate Skipped"]
    Dedup -->|No| Drm{"EPUB DRM Check (fflate: rights.xml / encryption.xml)"}
    Drm -->|Protected| SkipDrm["Report DRM Skipped"]
    Drm -->|Clear| Meta["Extract & Sanitize Metadata + Cover (DOMPurify)"]
    Meta --> Store{"OPFS Available?"}
    Store -->|Yes| Opfs["Write Binary to OPFS books/"]
    Store -->|No / SecurityError| IdbBlob["Fallback: Write to IndexedDB bookBlobs"]
    Opfs --> Record["Save BookRecord to sanctum-db books"]
    IdbBlob --> Record
    Record --> UI["LibraryView Card Grid & Storage Pill"]
```

### 2. Reader & Security Boundary

```mermaid
flowchart TD
    Library["LibraryView (User Opens Book)"] --> Shell["ReaderShell (Error Boundary + Top Bar)"]
    Shell --> Binary["BinaryStorage.read(bookId)"]
    Binary --> Router{"Format Router (book.format)"}

    Router -->|pdf| Pdf["PdfReader (Canvas + DPR Scaling)"]
    Pdf --> Worker["Bundled Local pdfjs-dist Web Worker (.mjs)"]
    Pdf --> PdfState["Persisted Page & Fraction (sanctum-db progress)"]

    Router -->|epub, mobi, azw3, fb2, cbz| Epub["EpubReader (foliate-js custom element)"]
    Epub --> Policy["Security Boundary: CSP + Block Script Manifest Items"]
    Policy --> Frame["Sandboxed Book Iframe (allow-same-origin allow-scripts + CSP)"]
    Epub --> MetaSafe["Sanitized Title, Author, TOC Labels (DOMPurify)"]
    Epub --> EpubState["Debounced CFI & Fraction (sanctum-db progress)"]
```

## Security Notes

- `foliate-js` assigns `sandbox="allow-same-origin allow-scripts"` to EPUB iframes due to a WebKit event-handling workaround (WebKit Bug 218086). Because `allow-scripts` is present, **Content Security Policy** and **manifest script blocking** (`transformTarget` `'load'` listener setting `detail.allow = false` when `detail.isScript` is true) are enforced together so untrusted book scripts never run.
- All extracted metadata strings, TOC labels, and any rendered HTML fragments pass through `DOMPurify` before display.
- `detectDrm` allows standard EPUB font obfuscation (`http://www.idpf.org/2008/embedding` and `http://ns.adobe.com/pdf/enc#RC`) while skipping DRM-encrypted archives cleanly.
