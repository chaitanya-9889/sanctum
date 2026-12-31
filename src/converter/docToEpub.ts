import { sanitizeHtml, sanitizeText } from '../security/sanitizer'
import { buildEpub3 } from './epubPackager'
import type { ContentBlock, EpubBuildResult, EpubChapterInput } from './types'

export interface DocConversionResult extends EpubBuildResult {
  file: File
  blob: Blob
}

const XHTML_NS = 'http://www.w3.org/1999/xhtml'
const TXT_CHAPTER_HEADING_RE =
  /^(?:chapter\s+(?:\d+|[ivxlcdm]+)|part\s+(?:\d+|[ivxlcdm]+)|book\s+(?:\d+|[ivxlcdm]+))\b.*$/i
const MAX_TXT_PARAGRAPHS_PER_CHAPTER = 120

/**
 * Splits sanitized HTML into well-formed XHTML chapters on <h1>/<h2> boundaries
 * using DOMParser -> XHTML document adoption -> XMLSerializer so every output
 * tag (<br />, <hr />, <img />) is strictly valid XML for foliate-js.
 */
function htmlToXhtmlChapters(
  sanitizedHtml: string,
  fallbackTitle: string,
): EpubChapterInput[] {
  const parser = new DOMParser()
  const htmlDoc = parser.parseFromString(sanitizedHtml, 'text/html')
  const nodes = Array.from(htmlDoc.body.childNodes)
  const serializer = new XMLSerializer()

  const serializeNodesAsXhtml = (list: ChildNode[]): string => {
    const xhtmlDoc = document.implementation.createDocument(XHTML_NS, 'div', null)
    const container = xhtmlDoc.documentElement
    for (const node of list) {
      const imported = xhtmlDoc.importNode(node, true)
      container.appendChild(imported)
    }
    // Serialize child nodes directly (without outer wrapper <div>).
    return Array.from(container.childNodes)
      .map((child) => serializer.serializeToString(child))
      .join('\n')
      .trim()
  }

  const chapters: EpubChapterInput[] = []
  let currentNodes: ChildNode[] = []
  let currentTitle = fallbackTitle

  const flush = () => {
    const hasContent = currentNodes.some(
      (node) =>
        (node.textContent?.trim().length ?? 0) > 0 ||
        (node instanceof Element &&
          ['IMG', 'HR', 'TABLE', 'PRE'].includes(node.tagName.toUpperCase())),
    )
    if (!hasContent) {
      currentNodes = []
      return
    }
    chapters.push({
      id: `ch-${chapters.length + 1}`,
      title: sanitizeText(currentTitle) || `Chapter ${chapters.length + 1}`,
      xhtmlBody: serializeNodesAsXhtml(currentNodes),
    })
    currentNodes = []
  }

  for (const node of nodes) {
    if (
      node instanceof Element &&
      (node.tagName.toUpperCase() === 'H1' || node.tagName.toUpperCase() === 'H2')
    ) {
      const headingText = sanitizeText(node.textContent)
      if (currentNodes.length > 0 && headingText) {
        flush()
      }
      if (headingText) {
        currentTitle = headingText
      }
    }
    currentNodes.push(node)
  }

  flush()

  if (chapters.length === 0) {
    return [
      {
        id: 'ch-1',
        title: fallbackTitle,
        blocks: [{ type: 'p', text: sanitizeText(htmlDoc.body.textContent) || '(Empty document)' }],
      },
    ]
  }

  return chapters
}

function splitPlainTextIntoChapters(
  rawText: string,
  fallbackTitle: string,
): EpubChapterInput[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const rawParagraphs = normalized
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)

  if (rawParagraphs.length === 0) {
    return [
      {
        id: 'ch-1',
        title: fallbackTitle,
        blocks: [{ type: 'p', text: '(Empty document)' }],
      },
    ]
  }

  const chapters: EpubChapterInput[] = []
  let currentBlocks: ContentBlock[] = []
  let currentTitle = fallbackTitle
  let paragraphCount = 0

  const flush = () => {
    if (currentBlocks.length > 0) {
      chapters.push({
        id: `ch-${chapters.length + 1}`,
        title: currentTitle,
        blocks: currentBlocks,
      })
      currentBlocks = []
      paragraphCount = 0
    }
  }

  for (const chunk of rawParagraphs) {
    const singleLine = chunk.replace(/\s+/g, ' ').trim()
    const isChapterHeading =
      !chunk.includes('\n') &&
      singleLine.length <= 120 &&
      TXT_CHAPTER_HEADING_RE.test(singleLine)

    if (isChapterHeading) {
      flush()
      currentTitle = sanitizeText(singleLine) || `Chapter ${chapters.length + 1}`
      currentBlocks.push({ type: 'h1', text: currentTitle })
      continue
    }

    if (paragraphCount >= MAX_TXT_PARAGRAPHS_PER_CHAPTER) {
      flush()
      currentTitle = `Section ${chapters.length + 1}`
    }

    currentBlocks.push({ type: 'p', text: singleLine })
    paragraphCount += 1
  }

  flush()
  return chapters
}

function finalizeResult(result: EpubBuildResult): DocConversionResult {
  const copy = new Uint8Array(result.bytes.byteLength)
  copy.set(result.bytes)
  const blob = new Blob([copy.buffer], { type: 'application/epub+zip' })
  const file = new File([blob], result.fileName, {
    type: 'application/epub+zip',
  })
  return { ...result, file, blob }
}

export async function convertMarkdownToEpub(
  file: File,
  titleInput: string,
  authorInput: string,
): Promise<DocConversionResult> {
  const { parse } = await import('marked')
  const markdownText = await file.text()
  const rawHtml = parse(markdownText, { async: false })
  const safeHtml = sanitizeHtml(rawHtml)
  const title = sanitizeText(titleInput) || 'Converted Markdown'
  const author = sanitizeText(authorInput) || 'Unknown Author'
  const chapters = htmlToXhtmlChapters(safeHtml, title)
  const result = buildEpub3({ title, author, chapters })
  return finalizeResult(result)
}

export async function convertDocxToEpub(
  file: File,
  titleInput: string,
  authorInput: string,
): Promise<DocConversionResult> {
  const mammothModule = await import('mammoth')
  const mammoth = mammothModule.default ?? mammothModule
  const arrayBuffer = await file.arrayBuffer()
  const converted = await mammoth.convertToHtml({ arrayBuffer })
  const safeHtml = sanitizeHtml(converted.value)
  const title = sanitizeText(titleInput) || 'Converted Document'
  const author = sanitizeText(authorInput) || 'Unknown Author'
  const chapters = htmlToXhtmlChapters(safeHtml, title)
  const result = buildEpub3({ title, author, chapters })
  return finalizeResult(result)
}

export async function convertTxtToEpub(
  file: File,
  titleInput: string,
  authorInput: string,
): Promise<DocConversionResult> {
  const text = await file.text()
  const title = sanitizeText(titleInput) || 'Converted Text'
  const author = sanitizeText(authorInput) || 'Unknown Author'
  const chapters = splitPlainTextIntoChapters(text, title)
  const result = buildEpub3({ title, author, chapters })
  return finalizeResult(result)
}

export async function convertDocumentToEpub(
  file: File,
  titleInput: string,
  authorInput: string,
): Promise<DocConversionResult> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return convertMarkdownToEpub(file, titleInput, authorInput)
  }
  if (lower.endsWith('.docx')) {
    return convertDocxToEpub(file, titleInput, authorInput)
  }
  if (lower.endsWith('.txt')) {
    return convertTxtToEpub(file, titleInput, authorInput)
  }
  throw new Error('Unsupported document type. Choose PDF, MD, DOCX, or TXT.')
}
