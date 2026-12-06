// Pure helpers, no `$`: tested in tests/logic.test.ts.

/** Below this many non-blank characters a PDF counts as a scan: the model gets the PDF itself. */
export const MIN_TEXT = 100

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
