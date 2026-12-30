# Sanctum — Project Context & Engineering Rules

Sanctum is a 100% client-side, offline-first e-book library and reader **website** (React + TypeScript + Vite) tailored for Data Science and Cybersecurity reading.

## Architecture Invariants
- **Website, not an installable app/PWA:** Zero backend server, no web app manifest (`manifest: false`), and no install prompt. Service Worker caching (`vite-plugin-pwa` with `registerType: 'autoUpdate'`, `injectRegister: 'script'`, `skipWaiting: true`, `clientsClaim: true`, and default `generateSW` strategy) exists solely for offline website availability.
- **Zero external runtime dependencies:** Never load workers, fonts, stylesheets, or scripts from CDNs. Bundle all workers locally (e.g., `pdfjs-dist/build/pdf.worker.min.mjs?url`) and rely on system font stacks or bundled local assets.
- **Vendored reader engine:** `src/vendor/foliate-js/` is vendored directly as normal repository files (without nested `.git`). Do not edit vendored code unless strictly necessary for security or compatibility; wrap it via `src/vendor/foliate-js.d.ts` and `src/reader/`. Alias `src/vendor/foliate-js/pdf.js` to `src/reader/foliatePdfStub.ts` in Vite/Vitest configs so the unused vendored PDF.js bundle is never emitted.
- **Lazy code-splitting:** Keep `ReaderShell`, `EpubReader`, and `PdfReader` lazy-loaded via `React.lazy` / `Suspense`, and dynamically import `pdfjs-dist` in `bookImporter.ts` only when handling `.pdf` files.

## Storage Rules
- **Managed binary storage (`src/storage/opfs.ts`):** Store managed imported book binaries in OPFS (`navigator.storage.getDirectory()` under `books/`). Automatically fall back to IndexedDB `bookBlobs` if OPFS is unavailable or throws `SecurityError` (or any storage access error during initialization/read/write).
- **Zero-copy mounted folders (`src/storage/folderMount.ts`):** Use the File System Access API strictly in `'read'` mode. Never copy folder-mounted book binaries (`storageType: 'folder'`) into OPFS or IndexedDB `bookBlobs`. Unmounting a folder or unlinking a folder-backed book removes only IndexedDB records and must **never** modify or delete files on disk. Request folder permissions (`requestPermission`) only from explicit user click handlers.
- **Structured data (`src/storage/db.ts`):** Store all metadata, progress, annotations, settings, fallback blobs, mounted folder handles, and shelves in IndexedDB via `idb` under database name `sanctum-db` (version 3, guarded with `oldVersion < 1`, `oldVersion < 2`, and `oldVersion < 3`):
  - `books` (`keyPath: 'id'`, indexes `by-hash` unique on `sha256` and `by-folderId` on `folderId`; optional `finishedAt`, `storageType`, `folderId`, `relativePath`, `shelves`, `tags`, `seriesName`, `seriesIndex`, `description`, `estimatedMinutes`)
  - `progress` (`keyPath: 'bookId'`)
  - `annotations` (`keyPath: 'id'`, index `by-bookId` on `bookId`)
  - `settings` (`keyPath: 'key'` — stores `readerPreferences`)
  - `bookBlobs` (`keyPath: 'bookId'`)
  - `mountedFolders` (`keyPath: 'id'`)
  - `shelves` (`keyPath: 'id'`)
- **Persistence (`src/storage/persistence.ts`):** Request `navigator.storage.persist()` safely on startup and report `{ usage, quota, persisted, backend }` via `navigator.storage.estimate()`.

## Security & Visual Invariants (Zero Trust on Book Files)
- **Treat all imported and folder-linked book files as untrusted input.**
- **Sanitization (`src/security/sanitizer.ts`):** Sanitize all untrusted HTML, SVG, extracted metadata, and user-edited metadata (`title`, `author`, `seriesName`, `tags`, `description`, shelf names) via `DOMPurify` (`sanitizeText`, `sanitizeHtml`).
- **No untrusted script execution:** EPUB/foliate iframes must never execute untrusted book scripts. Enforce a strict Content Security Policy (blocking external/inline untrusted scripts) and reject script manifest items via `book.transformTarget` `'load'` events (`detail.isScript` -> `detail.allow = false`). Note that `foliate-js` sets `sandbox="allow-same-origin allow-scripts"` for a WebKit event-handling workaround; CSP + script blocking are mandatory defense-in-depth layers.
- **DRM & Rights detection (`src/security/sanitizer.ts`):** Inspect EPUB archives with `fflate` before storing or linking. Skip files containing `META-INF/rights.xml` or `META-INF/encryption.xml` entries that use algorithms other than standard font obfuscation (`http://www.idpf.org/2008/embedding`, `http://ns.adobe.com/pdf/enc#RC`). Fail closed on malformed `encryption.xml` and report skipped DRM books cleanly without crashing bulk import or folder scan.
- **Hashing & Deduplication:** Compute SHA-256 digests using `crypto.subtle.digest('SHA-256', buffer)` and skip duplicates matching the IndexedDB `by-hash` index.
- **Visual-Safe Dark Mode (`src/reader/readerStyles.ts`, `src/reader/visualSafeDark.ts`):** Never apply `filter: invert()` to `<img>` or `<picture>` elements in EPUB dark/midnight themes; detect transparent diagrams/equations safely via offscreen canvas alpha sampling (`try/catch` for tainted canvases) and apply a soft light matte (`.sanctum-transparent-visual`).

## Coding Standards & Verification
- **Strict TypeScript:** No `any` in application code. Restrict loose typing strictly to narrow, documented vendor boundary declarations (`src/vendor/foliate-js.d.ts`). Keep File System Access API types in `src/types/fsa.ts`.
- **ESLint:** Respect `erasableSyntaxOnly`, `verbatimModuleSyntax`, `noUnusedLocals`, and `noUnusedParameters`. Keep `src/vendor/**`, `dist/`, and `dev-dist/` excluded from ESLint to prevent formatting churn on vendored code.
- **Modular layout:**
  - `src/types/` — Shared domain interfaces, preferences, and File System Access API declarations.
  - `src/security/` — Zero-trust helpers (`DOMPurify` sanitizers, DRM detection, SHA-256 hashing).
  - `src/storage/` — IndexedDB (`sanctum-db` v3), OPFS + `bookBlobs` binary storage abstraction, persistence checks, bulk importer, and zero-copy folder mounting.
  - `src/reader/` — Lazy-loaded format router (`ReaderShell`), `EpubReader`, `PdfReader`, `foliatePdfStub.ts`, `readerStyles.ts`, `visualSafeDark.ts`, and `ReaderSettingsDrawer.tsx`.
  - `src/library/` — `LibraryView`, `libraryFilters.ts`, and `MetadataEditorModal.tsx`.
- **Testing & checks:**
  - `npm test` — Run deterministic Vitest unit tests (`vitest.config.ts`, `jsdom`, `VitePWA` excluded).
  - `npm run test:watch` — Run Vitest in watch mode.
  - `npm run lint` — ESLint check.
  - `npm run build` — `tsc -b && vite build` including offline SW generation.
- **Resource hygiene:** Always revoke created Object URLs, disconnect observers/listeners (including pruning detached chapter documents in `EpubReader`), run `page.cleanup()` in `finally` for PDF renders, and destroy `foliate-js` views and `pdfjs-dist` loading tasks/render tasks on unmount.

## Windows & Git Hygiene
- Use Windows PowerShell 5.1-friendly commands (`;`, `Get-ChildItem`, `Remove-Item`) in documentation and scripts; avoid POSIX-only idioms (`rm -rf`, `grep`, `&&`).
- Never log, modify, or commit `.env*` files, private keys/certificates (`*.key`, `*.pem`, `*.pfx`, `*.p12`, `*.jks`, `*.keystore`), build artifacts (`dist/`, `dev-dist/`), or personal book binaries (`*.epub`, `*.pdf`, `*.mobi`, `*.azw3`, `*.cbz`, `*.fb2`).
- Keep `src/vendor/**` ignored in ESLint formatting and linting runs.
