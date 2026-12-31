export type Sm2Rating = 0 | 1 | 2 | 3

export interface VocabularyCardRecord {
  id: string
  word: string
  normalizedWord: string
  definition: string
  partOfSpeech?: string
  contextSentence?: string
  bookId?: string
  bookTitle?: string
  cfi?: string
  createdAt: number
  updatedAt: number
  repetitions: number
  intervalDays: number
  easeFactor: number
  lapses: number
  nextReviewAt: number
  lastReviewedAt?: number
}

export type OpdsCatalogKind = 'opds' | 'gutendex'

export interface OpdsCatalogRecord {
  id: string
  name: string
  url: string
  description?: string
  kind: OpdsCatalogKind
  isBuiltIn?: boolean
  createdAt: number
}

export interface OpdsAcquisitionLink {
  href: string
  type: string
  formatLabel: string
  rel?: string
  title?: string
}

export interface OpdsEntry {
  id: string
  title: string
  authors: string[]
  summary: string
  language?: string
  updated?: string
  categories: string[]
  acquisitionLinks: OpdsAcquisitionLink[]
  coverUrl?: string
  thumbnailUrl?: string
}

export interface OpdsNavigationLink {
  title: string
  href: string
  type?: string
  rel?: string
}

export interface OpdsFeedPage {
  title: string
  url: string
  kind: OpdsCatalogKind
  navigation: OpdsNavigationLink[]
  entries: OpdsEntry[]
  nextUrl?: string
  prevUrl?: string
  searchTemplate?: string
  totalResults?: number
}
