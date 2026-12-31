import DOMPurify from 'dompurify'
import { unzip } from 'fflate'

const ALLOWED_FONT_OBFUSCATION_ALGORITHMS = new Set([
  'http://www.idpf.org/2008/embedding',
  'http://ns.adobe.com/pdf/enc#RC',
])

const EPUB_IFRAME_CSP = [
  "default-src 'none'",
  "script-src 'none'",
  "style-src 'unsafe-inline' blob:",
  'img-src blob: data:',
  'font-src blob: data:',
  'media-src blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
].join('; ')

const FORBIDDEN_MARKUP_TAGS = [
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'base',
  'form',
  'noscript',
]

const DANGEROUS_URL_ATTRIBUTES = ['href', 'src', 'xlink:href', 'poster', 'action', 'formaction']

const textDecoder = new TextDecoder()

/**
 * Strips all HTML/SVG markup and collapses whitespace into safe plain text.
 * Uses DOMPurify's fragment output so plain characters like "&" are preserved.
 */
export function sanitizeText(input: string | null | undefined): string {
  if (!input) return ''
  const fragment = DOMPurify.sanitize(String(input), {
    ALLOWED_TAGS: [],
    ALLOWED_ATTR: [],
    KEEP_CONTENT: true,
    RETURN_DOM_FRAGMENT: true,
  })
  return (fragment?.textContent ?? '').replace(/\s+/g, ' ').trim()
}

/**
 * Sanitizes untrusted HTML fragments before rendering in the application DOM.
 */
export function sanitizeHtml(input: string | null | undefined): string {
  if (!input) return ''
  return DOMPurify.sanitize(String(input), {
    USE_PROFILES: { html: true, svg: false, svgFilters: false },
    FORBID_TAGS: [
      'script',
      'style',
      'iframe',
      'frame',
      'object',
      'embed',
      'applet',
      'form',
      'input',
      'button',
      'textarea',
      'select',
      'base',
      'meta',
      'link',
    ],
    FORBID_ATTR: [
      'onerror',
      'onload',
      'onclick',
      'onmouseover',
      'onfocus',
      'onblur',
      'style',
      'srcdoc',
      'formaction',
    ],
  })
}

/**
 * Sanitizes untrusted inline SVG markup for safe lightbox snapshot display.
 */
export function sanitizeSvg(input: string | null | undefined): string {
  if (!input) return ''
  return DOMPurify.sanitize(String(input), {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
    FORBID_ATTR: [
      'onerror',
      'onload',
      'onclick',
      'onmouseover',
      'onfocus',
      'onblur',
      'onanimationstart',
      'onpointerdown',
    ],
  })
}

/**
 * Strips untrusted executable elements, inline event handlers, and javascript: URLs
 * from EPUB/book XHTML or HTML documents, and injects a strict CSP meta tag.
 * Intended for foliate-js transformTarget 'data' hooks.
 */
export function sanitizeBookDocumentMarkup(
  rawMarkup: string,
  mediaType: string,
): string {
  const isXml =
    mediaType === 'application/xhtml+xml' || mediaType === 'image/svg+xml'
  const parser = new DOMParser()
  let doc = parser.parseFromString(
    rawMarkup,
    isXml ? (mediaType as DOMParserSupportedType) : 'text/html',
  )
  let serializeAsXml = isXml

  if (isXml && doc.querySelector('parsererror')) {
    if (mediaType === 'image/svg+xml') {
      return '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
    }
    doc = parser.parseFromString(rawMarkup, 'text/html')
    serializeAsXml = false
  }

  for (const tag of FORBIDDEN_MARKUP_TAGS) {
    for (const el of Array.from(doc.getElementsByTagName(tag))) {
      el.remove()
    }
  }

  // Remove any author-provided CSP or refresh meta tags before injecting our own.
  for (const meta of Array.from(doc.querySelectorAll('meta[http-equiv]'))) {
    const httpEquiv = meta.getAttribute('http-equiv')?.trim().toLowerCase()
    if (httpEquiv === 'refresh' || httpEquiv === 'content-security-policy') {
      meta.remove()
    }
  }

  for (const el of Array.from(doc.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on') || name === 'srcdoc') {
        el.removeAttribute(attr.name)
        continue
      }
      if (DANGEROUS_URL_ATTRIBUTES.includes(name)) {
        const normalized = stripControlAndWhitespace(attr.value).toLowerCase()
        if (
          normalized.startsWith('javascript:') ||
          normalized.startsWith('vbscript:')
        ) {
          el.removeAttribute(attr.name)
        }
      }
    }
  }

  if (mediaType !== 'image/svg+xml') {
    let head = doc.querySelector('head')
    if (!head && doc.documentElement) {
      head = serializeAsXml
        ? doc.createElementNS('http://www.w3.org/1999/xhtml', 'head')
        : doc.createElement('head')
      doc.documentElement.prepend(head)
    }
    if (head) {
      const cspMeta = serializeAsXml
        ? doc.createElementNS('http://www.w3.org/1999/xhtml', 'meta')
        : doc.createElement('meta')
      cspMeta.setAttribute('http-equiv', 'Content-Security-Policy')
      cspMeta.setAttribute('content', EPUB_IFRAME_CSP)
      head.prepend(cspMeta)
    }
  }

  if (serializeAsXml) {
    return new XMLSerializer().serializeToString(doc)
  }
  const doctype = doc.doctype ? `<!DOCTYPE ${doc.doctype.name}>` : '<!DOCTYPE html>'
  return `${doctype}${doc.documentElement.outerHTML}`
}

/**
 * Computes a lowercase hex SHA-256 digest of the given ArrayBuffer.
 */
export async function computeSha256(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer)
  const hashBytes = new Uint8Array(hashBuffer)
  let hex = ''
  for (let i = 0; i < hashBytes.length; i += 1) {
    hex += hashBytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  )
}

function stripControlAndWhitespace(value: string): string {
  let result = ''
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 0x20) {
      result += value[i]
    }
  }
  return result
}

function hasNonObfuscationEncryption(xmlText: string): boolean {
  const parser = new DOMParser()
  const doc = parser.parseFromString(xmlText, 'application/xml')
  if (doc.querySelector('parsererror')) {
    // Fail closed if encryption.xml cannot be safely parsed.
    return true
  }

  const encryptedNodes = Array.from(
    doc.getElementsByTagNameNS('*', 'EncryptedData'),
  )
  const fallbackNodes =
    encryptedNodes.length > 0
      ? encryptedNodes
      : Array.from(doc.getElementsByTagName('EncryptedData'))

  if (fallbackNodes.length === 0) {
    return false
  }

  for (const node of fallbackNodes) {
    const methods = node.getElementsByTagNameNS('*', 'EncryptionMethod')
    const methodEl =
      methods[0] ?? node.getElementsByTagName('EncryptionMethod')[0]
    const algorithm = methodEl?.getAttribute('Algorithm')?.trim() ?? ''
    if (!algorithm || !ALLOWED_FONT_OBFUSCATION_ALGORITHMS.has(algorithm)) {
      return true
    }
  }

  return false
}

/**
 * Inspects an EPUB archive using fflate (filtering to META-INF entries only)
 * and returns true when DRM or non-font-obfuscation encryption is detected.
 */
export async function detectDrm(file: File): Promise<boolean> {
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  if (!hasZipSignature(header)) {
    return false
  }

  // Only inspect META-INF/rights.xml and META-INF/encryption.xml for EPUB containers.
  const lowerName = file.name.toLowerCase()
  if (lowerName.endsWith('.cbz')) {
    return false
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const extracted = await new Promise<Record<string, Uint8Array>>(
    (resolve, reject) => {
      unzip(
        bytes,
        {
          filter(entry) {
            const normalized = entry.name.replace(/\\/g, '/').toLowerCase()
            return (
              normalized === 'meta-inf/rights.xml' ||
              normalized === 'meta-inf/encryption.xml'
            )
          },
        },
        (err, data) => {
          if (err) {
            reject(err)
          } else {
            resolve(data)
          }
        },
      )
    },
  )

  for (const [entryName, content] of Object.entries(extracted)) {
    const normalized = entryName.replace(/\\/g, '/').toLowerCase()
    if (normalized === 'meta-inf/rights.xml') {
      return true
    }
    if (normalized === 'meta-inf/encryption.xml') {
      const xmlText = textDecoder.decode(content)
      if (hasNonObfuscationEncryption(xmlText)) {
        return true
      }
    }
  }

  return false
}
