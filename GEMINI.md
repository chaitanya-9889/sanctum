# Sanctum — Project Context & Engineering Rules

Sanctum is a 100% client-side, offline-first e-book library and reader **website** (React + TypeScript + Vite) tailored for Data Science and Cybersecurity reading.

## Architecture Invariants
- **Website, not an installable app/PWA:** Zero backend server, no web app manifest (`manifest: false`), and no install prompt. Service Worker caching (`vite-plugin-pwa` with `registerType: 'autoUpdate'` and default `generateSW` strategy) exists solely for offline website availability.
- **Zero external runtime dependencies:** Never load workers, fonts, stylesheets, or scripts from CDNs. Bundle all workers locally (e.g., `pdfjs-dist/build/pdf.worker.min.mjs?url`) and rely on system font stacks or bundled local assets.
- **Vendored reader engine:** `src/vendor/foliate-js/` is vendored directly as normal repository files (without nested `.git`). Do not edit vendored code unless strictly necessary for security or compatibility; wrap it via `src/vendor/foliate-js.d.ts` and `src/reader/`.

## Storage Rules
- **Binary storage (`src/storage/opfs.ts`):** Store book binaries in OPFS (`navigator.storage.getDirectory()` under `books/`). Automatically fall back to IndexedDB `bookBlobs` if OPFS is unavailable or throws `SecurityError` (or any storage access error during initialization/read/write).
- **Structured data (`src/storage/db.ts`):** Store all metadata, progress, annotations, settings, and fallback blobs in IndexedDB via `idb` under database name `sanctum-db` (version 1):
  - `books` (`keyPath: 'id'`, index `by-hash` on `sha256`)
  - `progress` (`keyPath: 'bookId'`)
  - `annotations` (`keyPath: 'id'`, index `by-bookId` on `bookId`)
  - `settings` (`keyPath: 'key'`)
  - `bookBlobs` (`keyPath: 'bookId'`)
- **Persistence (`src/storage/persistence.ts`):** Request `navigator.storage.persist()` safely on startup and report `{ usage, quota, persisted, backend }` via `navigator.storage.estimate()`.

## Security Invariants (Zero Trust on Book Files)
- **Treat all imported book files as untrusted input.**
- **Sanitization (`src/security/sanitizer.ts`):** Sanitize all untrusted HTML, SVG, and extracted metadata (`title`, `author`, labels) via `DOMPurify` (`sanitizeText`, `sanitizeHtml`).
- **No untrusted script execution:** EPUB/foliate iframes must never execute untrusted book scripts. Enforce a strict Content Security Policy (blocking external/inline untrusted scripts) and reject script manifest items via `book.transformTarget` `'load'` events (`detail.isScript` -> `detail.allow = false`). Note that `foliate-js` sets `sandbox="allow-same-origin allow-scripts"` for a WebKit event-handling workaround; CSP + script blocking are mandatory defense-in-depth layers.
- **DRM & Rights detection (`src/security/sanitizer.ts`):** Inspect EPUB archives with `fflate` before storing. Skip files containing `META-INF/rights.xml` or `META-INF/encryption.xml` entries that use algorithms other than standard font obfuscation (`http://www.idpf.org/2008/embedding`, `http://ns.adobe.com/pdf/enc#RC`). Report skipped DRM books cleanly without crashing bulk import.
- **Hashing & Deduplication:** Compute SHA-256 digests using `crypto.subtle.digest('SHA-256', buffer)` and skip duplicates matching the IndexedDB `by-hash` index.

## Coding Standards
- **Strict TypeScript:** No `any` in application code. Restrict loose typing strictly to narrow, documented vendor boundary declarations (`src/vendor/foliate-js.d.ts`).
- **ESLint:** Respect `erasableSyntaxOnly`, `verbatimModuleSyntax`, `noUnusedLocals`, and `noUnusedParameters`. Keep `src/vendor/**`, `dist/`, and `dev-dist/` excluded from ESLint to prevent formatting churn on vendored code.
- **Modular layout:**
  - `src/types/` — Shared domain interfaces and union types (`BookFormat`, `BookRecord`, `ReadingProgress`, `ImportResult`, etc.).
  - `src/security/` — Zero-trust helpers (`DOMPurify` sanitizers, DRM detection, SHA-256 hashing).
  - `src/storage/` — IndexedDB (`sanctum-db`), OPFS + `bookBlobs` binary storage abstraction, persistence checks, and bulk book importer.
  - `src/reader/` — Format router (`ReaderShell`), `EpubReader` (`foliate-js`), and `PdfReader` (`pdfjs-dist` local worker).
  - `src/library/` — Library UI, drag-and-drop import zone, book cards, and storage status pill.
- **Resource hygiene:** Always revoke created Object URLs, disconnect observers/listeners, destroy `foliate-js` views and `pdfjs-dist` documents/render tasks on unmount.

## Windows & Git Hygiene
- Use Windows PowerShell 5.1-friendly commands (`;`, `Get-ChildItem`, `Remove-Item`) in documentation and scripts; avoid POSIX-only idioms (`rm -rf`, `grep`, `&&`).
- Never log, modify, or commit `.env*` files, private keys/certificates (`*.key`, `*.pem`, `*.pfx`, `*.p12`, `*.jks`, `*.keystore`), build artifacts (`dist/`, `dev-dist/`), or personal book binaries (`*.epub`, `*.pdf`, `*.mobi`, `*.azw3`, `*.cbz`, `*.fb2`).
- Keep `src/vendor/**` ignored in ESLint formatting and linting runs.
