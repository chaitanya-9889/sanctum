declare module 'foliate-js/view.js' {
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

  export interface FoliateBook {
    metadata?: FoliateMetadata
    dir?: string
    toc?: FoliateTocItem[] | null
    transformTarget?: EventTarget
    getCover?: () => Promise<Blob | null> | Blob | null
    destroy?: () => void
    sections?: Array<{
      id?: string | number
      size?: number
      linear?: string
    }>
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
  }

  export function makeBook(file: File | Blob | string): Promise<FoliateBook>
}

interface HTMLElementTagNameMap {
  'foliate-view': import('foliate-js/view.js').FoliateViewElement
}
