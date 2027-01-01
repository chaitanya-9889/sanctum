export type ContentBlockType =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'p'
  | 'blockquote'
  | 'pre'
  | 'hr'
  | 'html'

export interface ContentBlock {
  type: ContentBlockType
  text?: string
  html?: string
}

export interface EpubChapterInput {
  id: string
  title: string
  xhtmlBody?: string
  blocks?: ContentBlock[]
}

export interface EpubImageAsset {
  id: string
  filename: string
  mediaType: string
  data: Uint8Array
}

export interface EpubBuildOptions {
  title: string
  author: string
  language?: string
  description?: string
  identifier?: string
  chapters: EpubChapterInput[]
  images?: EpubImageAsset[]
  coverImageId?: string
}

export interface EpubBuildResult {
  bytes: Uint8Array
  fileName: string
  chapterCount: number
  wordCount: number
}
