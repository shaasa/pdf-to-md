import type { EngineInterface, Register } from 'claude-code'
import { cacheName, isPdf, isReadable, toMarkdown } from './logic'
import { loadPdfium, type Pdfium } from './vendor/pdfium.js'

const CHUNK = 4 * 1024 * 1024 // $.fs.read answers at most 4 MiB
const MAX_BYTES = 64 * 1024 * 1024
const MAX_MS = 20_000

let pdfium: Promise<Pdfium> | undefined // loaded on the first PDF, not at start

export const register: Register = on => {
  // A PDF the model opens is read as Markdown instead; any failure leaves the PDF as it was.
  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    if (!isPdf(e.file_path)) return next(e)
    const md = await convert($, e.file_path).catch(() => undefined)
    if (md === undefined) return next(e)
    const { pages: _, ...rest } = e
    return next({ ...rest, file_path: md })
  })
}

/** The path of the PDF's Markdown, made once per version of the file; undefined for a scan. */
async function convert($: EngineInterface, path: string): Promise<string | undefined> {
  const { kind, size, mtimeMs } = await $.fs.stat(path)
  if (kind !== 'file' || size > MAX_BYTES) return undefined
  const { CLAUDE_PLUGIN_DATA: data } = await $.process.hookEnv()
  const out = `${data}/cache/${cacheName(path, size, mtimeMs)}`
  if (await $.fs.exists(out)) return out

  const bytes = new Uint8Array(size)
  for (let at = 0; at < size; at += CHUNK) {
    const { base64 } = await $.fs.read(path, { as: 'bytes', offset: at, length: CHUNK })
    bytes.set(Uint8Array.from(atob(base64), c => c.charCodeAt(0)), at)
  }
  const pages = extract(await (pdfium ??= loadPdfium($)), bytes)
  const md = pages && toMarkdown(path.split('/').pop()!, pages)
  if (md === undefined) return undefined
  await $.fs.write(out, md)
  return out
}

/** Each page's text, or undefined for a file PDFium cannot open (damaged, locked) or a page it cannot read well. */
function extract(p: Pdfium, bytes: Uint8Array): string[] | undefined {
  const { malloc, free } = p.pdfium.wasmExports
  const ptr = malloc(bytes.length)
  p.pdfium.HEAPU8.set(bytes, ptr)
  const doc = p.FPDF_LoadMemDocument(ptr, bytes.length, '')
  try {
    if (!doc) return undefined
    const deadline = Date.now() + MAX_MS
    const pages: string[] = []
    // shortcut: the deadline is checked between pages, not inside one; a pathological page can still run long.
    for (let i = 0; i < p.FPDF_GetPageCount(doc); i++) {
      if (Date.now() > deadline) return undefined
      const page = p.FPDF_LoadPage(doc, i)
      const text = p.FPDFText_LoadPage(page)
      const count = p.FPDFText_CountChars(text)
      const buf = malloc((count + 1) * 2)
      p.FPDFText_GetText(text, 0, count, buf)
      const read = p.pdfium.UTF16ToString(buf)
      let unmapped = 0
      for (let c = 0; c < count; c++) unmapped += p.FPDFText_HasUnicodeMapError(text, c) ? 1 : 0
      const objects = p.FPDFPage_CountObjects(page)
      free(buf)
      p.FPDFText_ClosePage(text)
      p.FPDF_ClosePage(page)
      if (!isReadable({ chars: count, unmapped, text: read, objects })) return undefined
      pages.push(read)
    }
    return pages
  } finally {
    if (doc) p.FPDF_CloseDocument(doc)
    free(ptr)
  }
}

