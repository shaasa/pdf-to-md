// Pure helpers, no `$`: tested in tests/logic.test.ts.

/** Below this many non-blank characters a PDF counts as a scan: the model gets the PDF itself. */
export const MIN_TEXT = 100

/** What the dialog offers when a PDF has pages its text cannot be read from. */
export const OCR_YES = 'Transcribe with OCR'
export const OCR_NO = 'Send the PDF as is'

/** Rendering for OCR: 300 dpi, the resolution Tesseract is tuned for, capped in pixels for large-format pages. */
const OCR_DPI = 300
const OCR_MAX_PIXELS = 9_000_000

/**
 * Whether a page's extracted text can be trusted: false when PDFium flags over a tenth of its
 * characters as having no Unicode mapping (the text comes out as gibberish), or when the page
 * draws something other than text (`drawings`: images, paths) but holds next to no text: a scan or a picture.
 */
export function isReadable(page: { chars: number; unmapped: number; text: string; drawings: number }): boolean {
  if (page.unmapped > page.chars / 10) return false
  return page.drawings === 0 || page.text.replace(/\s/g, '').length >= 20
}

export function isPdf(path: string): boolean {
  return /\.pdf$/i.test(path)
}

/**
 * The Markdown for a PDF's pages, or undefined when they hold too little text.
 * Pages read by OCR are marked in their heading.
 */
export function toMarkdown(name: string, pages: readonly string[], ocr: ReadonlySet<number> = new Set()): string | undefined {
  const text = pages.join('').replace(/\s/g, '').length
  if (text < MIN_TEXT) return undefined
  const body = pages.map((t, i) => `## Page ${i + 1}${ocr.has(i) ? ' (OCR)' : ''}\n\n${t.replace(/\r\n?/g, '\n').trim()}`)
  return `# ${name}\n\n${body.join('\n\n')}\n`
}

/** Raised when the Markdown a version writes changes, so files cached by an older version are not reused. */
const CACHE_FORMAT = 2

/** A file name for the cached Markdown: changes when the PDF's path, size or date does, or the cache format. */
export function cacheName(path: string, size: number, mtimeMs: number, kind: 'text' | 'ocr' = 'text'): string {
  let h = 0x811c9dc5
  for (const c of `${CACHE_FORMAT}\0${path}\0${size}\0${mtimeMs}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
  const base = path.split('/').pop()!.replace(/\.pdf$/i, '').replace(/[^\w.-]+/g, '_').slice(0, 60)
  return `${base}-${h.toString(16)}${kind === 'ocr' ? '.ocr' : ''}.md`
}

/** The pixel size to render a page of `width` × `height` points at for OCR. */
export function renderSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(OCR_DPI / 72, Math.sqrt(OCR_MAX_PIXELS / (width * height)))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** The bar for page `page` (from 1) of `total` under way: it fills with the pages done, the number is the page's. */
export function progress(page: number, total: number): string {
  const full = Math.round(((page - 1) / total) * 10)
  return `${'▰'.repeat(full)}${'▱'.repeat(10 - full)} ${page}/${total}`
}

/** The question asked before OCR. */
export function ocrQuestion(name: string, unreadable: number, total: number): string {
  const pages = unreadable === total ? `all ${total} pages` : `${unreadable} of its ${total} pages`
  return `${name}: ${pages} are scanned or hold text that cannot be extracted. Transcribe them with OCR? The transcription may be inaccurate, and it can take a few minutes. Otherwise Claude gets the PDF as it is.`
}
