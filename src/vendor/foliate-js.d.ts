declare module 'foliate-js/overlayer.js' {
  export type OverlayerDrawFn = (
    rects: DOMRectList | DOMRect[],
    options?: {
      color?: string
      width?: number
      radius?: number
      writingMode?: string
    },
  ) => SVGElement

  export class Overlayer {
    static highlight: OverlayerDrawFn
    static underline: OverlayerDrawFn
    static strikethrough: OverlayerDrawFn
    static squiggly: OverlayerDrawFn
    static outline: OverlayerDrawFn
  }
}

declare module 'foliate-js/view.js' {
  import type { OverlayerDrawFn } from 'foliate-js/overlayer.js'

  export interface FoliateLanguageMap {
    [locale: string]: string
  }

  export interface FoliateContributorObject {
    name?: string | FoliateLanguageMap
    role?: string | string[]
  }

  export type FoliateContributor =
    | string
    | FoliateLanguageMap
    | FoliateContributorObject
    | Array<string | FoliateLanguageMap | FoliateContributorObject>

  export interface FoliateMetadata {
    title?: string | FoliateLanguageMap
    author?: FoliateContributor
    language?: string | string[]
    description?: string
    publisher?: string
  }

  export interface FoliateTocItem {
    id?: number
    label?: string
    href?: string | null
    subitems?: FoliateTocItem[] | null
  }

  export interface FoliateTransformLoadDetail {
    type: string
    isScript: boolean
    allow: boolean
  }

  export interface FoliateTransformDataDetail {
    data: string | Blob | ArrayBuffer | Promise<string | Blob | ArrayBuffer>
    type: string
    readonly name: string
  }

  export interface FoliateBookSection {
    id?: string | number
    size?: number
    linear?: string
    createDocument?: () => Promise<Document> | Document
  }

  export interface FoliateResolvedHref {
    index: number
    anchor: (doc: Document) => Element | Range | number | null
  }

  export interface FoliateBook {
    metadata?: FoliateMetadata
    dir?: string
    toc?: FoliateTocItem[] | null
    transformTarget?: EventTarget
    getCover?: () => Promise<Blob | null> | Blob | null
    destroy?: () => void
    resolveHref?: (href: string) => FoliateResolvedHref | null
    isExternal?: (href: string) => boolean
    sections?: FoliateBookSection[]
    rendition?: {
      layout?: string
      spread?: string
    }
  }

  export interface FoliateRelocateDetail {
    fraction?: number
    cfi?: string
    range?: Range | null
    location?: {
      current?: number
      next?: number
      total?: number
    }
    section?: {
      current?: number
      total?: number
    }
    tocItem?: FoliateTocItem | null
    pageItem?: {
      label?: string
      href?: string | null
    } | null
  }

  export interface FoliateLoadDetail {
    doc: Document
    index: number
  }

  export interface FoliateLinkDetail {
    a: HTMLAnchorElement
    href: string
  }

  export interface FoliateAnnotation {
    value: string
    color?: string
    note?: string
  }

  export interface FoliateCreateOverlayDetail {
    index: number
  }

  export interface FoliateDrawAnnotationDetail {
    draw: (func: OverlayerDrawFn, opts?: { color?: string; width?: number }) => void
    annotation: FoliateAnnotation
    doc: Document
    range: Range
  }

  export interface FoliateShowAnnotationDetail {
    value: string
    index: number
    range: Range
  }

  export interface FoliateSearchExcerpt {
    pre: string
    match: string
    post: string
  }

  export interface FoliateSearchSubitem {
    cfi: string
    excerpt: FoliateSearchExcerpt
  }

  export type FoliateSearchYield =
    | 'done'
    | { progress: number }
    | { label: string; subitems: FoliateSearchSubitem[] }
    | { cfi: string; excerpt: FoliateSearchExcerpt }

  export interface FoliateSearchOptions {
    query: string
    index?: number
    matchCase?: boolean
    matchDiacritics?: boolean
    matchWholeWords?: boolean
    draw?: OverlayerDrawFn
    drawOptions?: { color?: string; width?: number }
  }

  export interface FoliateRenderer extends HTMLElement {
    setStyles?: (styles: string | [string, string]) => void
    setAttribute: (name: string, value: string) => void
    getContents?: () => Array<{ index?: number; doc?: Document }>
    destroy?: () => void
  }

  export interface FoliateViewElement extends HTMLElement {
    book?: FoliateBook
    renderer?: FoliateRenderer
    isFixedLayout: boolean
    lastLocation?: FoliateRelocateDetail | null
    open(book: File | Blob | string | FoliateBook): Promise<void>
    init(options: { lastLocation?: string; showTextStart?: boolean }): Promise<void>
    close(): void
    goTo(target: string | number | { fraction: number }): Promise<unknown>
    goToFraction(fraction: number): Promise<void>
    prev(distance?: number): Promise<void>
    next(distance?: number): Promise<void>
    goLeft(): Promise<void>
    goRight(): Promise<void>
    getCFI(index: number, range?: Range | null): string
    addAnnotation(
      annotation: FoliateAnnotation,
      remove?: boolean,
    ): Promise<{ index: number; label: string } | undefined>
    deleteAnnotation(
      annotation: FoliateAnnotation,
    ): Promise<{ index: number; label: string } | undefined>
    showAnnotation(annotation: FoliateAnnotation): Promise<void>
    search(opts: FoliateSearchOptions): AsyncGenerator<FoliateSearchYield, void, unknown>
    clearSearch(): void
  }

  export class View extends HTMLElement implements FoliateViewElement {
    book?: FoliateBook
    renderer?: FoliateRenderer
    isFixedLayout: boolean
    lastLocation?: FoliateRelocateDetail | null
    open(book: File | Blob | string | FoliateBook): Promise<void>
    init(options: { lastLocation?: string; showTextStart?: boolean }): Promise<void>
    close(): void
    goTo(target: string | number | { fraction: number }): Promise<unknown>
    goToFraction(fraction: number): Promise<void>
    prev(distance?: number): Promise<void>
    next(distance?: number): Promise<void>
    goLeft(): Promise<void>
    goRight(): Promise<void>
    getCFI(index: number, range?: Range | null): string
    addAnnotation(
      annotation: FoliateAnnotation,
      remove?: boolean,
    ): Promise<{ index: number; label: string } | undefined>
    deleteAnnotation(
      annotation: FoliateAnnotation,
    ): Promise<{ index: number; label: string } | undefined>
    showAnnotation(annotation: FoliateAnnotation): Promise<void>
    search(opts: FoliateSearchOptions): AsyncGenerator<FoliateSearchYield, void, unknown>
    clearSearch(): void
  }

  export function makeBook(file: File | Blob | string): Promise<FoliateBook>
}

interface HTMLElementTagNameMap {
  'foliate-view': import('foliate-js/view.js').FoliateViewElement
}
