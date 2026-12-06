// Pure helpers, no `$`: tested in tests/logic.test.ts.

/** Below this many non-blank characters a PDF counts as a scan: the model gets the PDF itself. */
export const MIN_TEXT = 100

/**
 * Whether a page's extracted text can be trusted: false when PDFium flags over a tenth of its
 * characters as having no Unicode mapping (the text comes out as gibberish), or when the page
 * draws something but holds next to no text (a scan or a picture).
 */
export function isReadable(page: { chars: number; unmapped: number; text: string; objects: number }): boolean {
  if (page.unmapped > page.chars / 10) return false
  return page.objects === 0 || page.text.replace(/\s/g, '').length >= 20
}

export function isPdf(path: string): boolean {
  return /\.pdf$/i.test(path)
}

/** The Markdown for a PDF's pages, or undefined when they hold too little text. */
export function toMarkdown(name: string, pages: readonly string[]): string | undefined {
  const text = pages.join('').replace(/\s/g, '').length
  if (text < MIN_TEXT) return undefined
  const body = pages.map((t, i) => `## Page ${i + 1}\n\n${t.replace(/\r\n?/g, '\n').trim()}`)
  return `# ${name}\n\n${body.join('\n\n')}\n`
}

/** A file name for the cached Markdown: changes when the PDF's path, size or date does. */
export function cacheName(path: string, size: number, mtimeMs: number): string {
  let h = 0x811c9dc5
  for (const c of `${path}\0${size}\0${mtimeMs}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
  const base = path.split('/').pop()!.replace(/\.pdf$/i, '').replace(/[^\w.-]+/g, '_').slice(0, 60)
  return `${base}-${h.toString(16)}.md`
}
