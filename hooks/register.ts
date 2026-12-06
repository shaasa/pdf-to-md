import type { EngineInterface, Register } from 'claude-code'
import { cacheName, isPdf, isReadable, OCR_NO, OCR_YES, ocrQuestion, progress, renderSize, toMarkdown } from './logic'
import { loadPdfium, type Pdfium } from './vendor/pdfium.js'
import { loadTesseract, type OcrEngine } from './vendor/tesseract.js'

const CHUNK = 3 * 1024 * 1024 // $.fs.read answers at most 4 MiB, and bytes come as base64: 4/3 as long
const MAX_BYTES = 64 * 1024 * 1024
const NOTICE_MS = 20_000 // how long OCR notices stay: a short OCR ends before anyone can read its progress

// Loaded on the first PDF, not at start. Module variables: a reload starts them over, which only costs a reload.
let pdfium: Promise<Pdfium> | undefined
let tesseract: Promise<OcrEngine> | undefined
const declined = new Set<string>() // PDFs the person chose to send as they are, this session
const running = new Set<string>() // PDFs being transcribed by OCR

type Pdf = { path: string; name: string; size: number; text: string; ocr: string }
type Page = { text: string; isReadable: boolean }

export const register: Register = on => {
  // A PDF the model opens is read as Markdown instead; any failure leaves the PDF as it was.
  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    if (!isPdf(e.file_path)) return next(e)
    const pdf = await locate($, e.file_path).catch(() => undefined)
    if (pdf === undefined) return aside($, e.file_path, 'not a file, or over 64 MB', next(e))
    const { pages: wanted, ...rest } = e

    if (await $.fs.exists(pdf.text)) return next({ ...rest, file_path: pdf.text })
    // From here the PDF has pages its text cannot be read from: asking for pages means wanting to see them as they are.
    const wantsPages = wanted !== undefined
    if (declined.has(pdf.path)) return next(e)
    if (await $.fs.exists(pdf.ocr)) return wantsPages ? next(e) : next({ ...rest, file_path: pdf.ocr })
    if (running.has(pdf.path)) return wantsPages ? next(e) : { deny: inProgress(pdf) }

    const bytes = await readBytes($, pdf).catch(() => undefined)
    const pages = bytes && (await analyse($, bytes).catch(() => undefined))
    if (bytes === undefined || pages === undefined) return aside($, pdf.path, 'PDFium cannot open it', next(e))
    if (next.signal.aborted) return next(e) // past the hook's time: the engine has gone on without it
    const unreadable = pages.filter(p => !p.isReadable).length
    if (unreadable === 0) {
      const md = toMarkdown(pdf.name, pages.map(p => p.text))
      if (md === undefined) return aside($, pdf.path, 'next to no text', next(e))
      await $.fs.write(pdf.text, md)
      return next({ ...rest, file_path: pdf.text })
    }
    // A subagent's read, or one asking for pages, gets the PDF: the question and the OCR result are the main conversation's.
    if (wantsPages || e.agentId !== undefined) return next(e)

    const answer = await $.ui.ask(ocrQuestion(pdf.name, unreadable, pages.length), {
      options: [OCR_YES, OCR_NO],
      header: 'PDF to text',
    }).catch(() => OCR_NO)
    if (answer !== OCR_YES) {
      declined.add(pdf.path)
      return next(e)
    }
    running.add(pdf.path)
    $.clock.after(0, () => void transcribe($, pdf, bytes, pages))
    return { deny: inProgress(pdf) }
  })
}

/** Logs why the mod left a PDF to `Read` as it is, to the debug log, and passes on what `Read` gave. */
function aside<T>($: EngineInterface, path: string, why: string, read: T): T {
  $.ui.log(`pdf-to-md: ${path} goes as it is: ${why}`, { to: 'debug' })
  return read
}

function inProgress(pdf: Pdf): string {
  return `pdf-to-md: ${pdf.path} is being transcribed with OCR, as the user chose. A message will give the transcription's path when it is ready; do not read the PDF again until then.`
}

/** Where the PDF's Markdown is cached, or undefined for a file not to convert. */
async function locate($: EngineInterface, path: string): Promise<Pdf | undefined> {
  const { kind, size, mtimeMs } = await $.fs.stat(path)
  if (kind !== 'file' || size > MAX_BYTES) return undefined
  const { CLAUDE_PLUGIN_DATA: data } = await $.process.hookEnv()
  return {
    path,
    name: path.split('/').pop()!,
    size,
    text: `${data}/cache/${cacheName(path, size, mtimeMs)}`,
    ocr: `${data}/cache/${cacheName(path, size, mtimeMs, 'ocr')}`,
  }
}

async function readBytes($: EngineInterface, pdf: Pdf): Promise<Uint8Array> {
  const bytes = new Uint8Array(pdf.size)
  for (let at = 0; at < pdf.size; at += CHUNK) {
    const { base64 } = await $.fs.read(pdf.path, { as: 'bytes', offset: at, length: CHUNK })
    bytes.set(Uint8Array.from(atob(base64), c => c.charCodeAt(0)), at)
  }
  return bytes
}

/** Each page's text and whether it can be trusted; undefined when PDFium cannot open the file. */
async function analyse($: EngineInterface, bytes: Uint8Array): Promise<Page[] | undefined> {
  const p = await (pdfium ??= loadPdfium($))
  return withDocument(p, bytes, doc => {
    const pages: Page[] = []
    for (let i = 0; i < p.FPDF_GetPageCount(doc); i++) pages.push(readPage(p, doc, i))
    return pages
  })
}

/** Transcribes the unreadable pages with OCR, out of the Read call, then tells the model where the text is. */
async function transcribe($: EngineInterface, pdf: Pdf, bytes: Uint8Array, pages: Page[]): Promise<void> {
  let outcome = 'failed'
  try {
    const p = await (pdfium ??= loadPdfium($))
    const ocr = await (tesseract ??= loadOcr($))
    const done = new Set<number>()
    const texts = pages.map(page => page.text)
    const todo = pages.flatMap((page, i) => (page.isReadable ? [] : [i]))
    $.ui.toast(`OCR of ${pdf.name} started: ${todo.length} ${todo.length === 1 ? 'page' : 'pages'}, progress under the prompt`, { timeoutMs: NOTICE_MS })
    for (const [n, i] of todo.entries()) {
      $.ui.status(`pdf-to-md: OCR of ${pdf.name} ${progress(n + 1, todo.length)}`)
      await $.clock.sleep(0) // yield between pages
      texts[i] = withDocument(p, bytes, doc => ocrPage(p, ocr, doc, i)) ?? ''
      done.add(i)
    }
    const md = toMarkdown(pdf.name, texts, done)
    if (md === undefined) throw new Error('no text found')
    await $.fs.write(pdf.ocr, md)
    outcome = `done, ${todo.length} ${todo.length === 1 ? 'page' : 'pages'}`
    await $.prompt.submit({
      text: `pdf-to-md: the OCR transcription of ${pdf.path} is ready at ${pdf.ocr}. Read it in place of the PDF. Pages marked (OCR) were recognised from images and may hold errors; to see one as it is, read the PDF with \`pages\`.`,
      wait: false,
    })
  } catch (err) {
    $.ui.log(`pdf-to-md: OCR of ${pdf.path} failed: ${err instanceof Error ? err.message : String(err)}`, { to: 'debug' })
    declined.add(pdf.path)
    await $.prompt.submit({
      text: `pdf-to-md: the OCR transcription of ${pdf.path} failed. Read the PDF itself.`,
      wait: false,
    })
  } finally {
    running.delete(pdf.path)
    // The outcome stays a while; another OCR's progress is left alone.
    if (running.size === 0) $.ui.status(`pdf-to-md: OCR of ${pdf.name} ${outcome}`)
    $.clock.after(NOTICE_MS, () => {
      if (running.size === 0) $.ui.status(undefined)
    })
  }
}

async function loadOcr($: EngineInterface): Promise<OcrEngine> {
  const engine = await loadTesseract($)
  const { base64 } = await $.fs.read(`${$.plugin.root}/hooks/vendor/ita.traineddata`, { as: 'bytes' })
  engine.loadModel(Uint8Array.from(atob(base64), c => c.charCodeAt(0)))
  return engine
}

/** Runs `use` on the PDF opened in PDFium, or gives undefined when it cannot be opened (damaged, locked). */
function withDocument<T>(p: Pdfium, bytes: Uint8Array, use: (doc: number) => T): T | undefined {
  const { malloc, free } = p.pdfium.wasmExports
  const ptr = malloc(bytes.length)
  p.pdfium.HEAPU8.set(bytes, ptr)
  const doc = p.FPDF_LoadMemDocument(ptr, bytes.length, '')
  try {
    return doc ? use(doc) : undefined
  } finally {
    if (doc) p.FPDF_CloseDocument(doc)
    free(ptr)
  }
}

function readPage(p: Pdfium, doc: number, i: number): Page {
  const { malloc, free } = p.pdfium.wasmExports
  const page = p.FPDF_LoadPage(doc, i)
  const text = p.FPDFText_LoadPage(page)
  const count = p.FPDFText_CountChars(text)
  const buf = malloc((count + 1) * 2)
  // With no characters PDFium writes nothing, not even the terminator: the buffer would read as garbage.
  const read = count > 0 && p.FPDFText_GetText(text, 0, count, buf) > 0 ? p.pdfium.UTF16ToString(buf) : ''
  let unmapped = 0
  for (let c = 0; c < count; c++) unmapped += p.FPDFText_HasUnicodeMapError(text, c) ? 1 : 0
  let drawings = 0
  for (let o = 0; o < p.FPDFPage_CountObjects(page); o++) {
    if (p.FPDFPageObj_GetType(p.FPDFPage_GetObject(page, o)) !== 1) drawings++ // 1: FPDF_PAGEOBJ_TEXT
  }
  free(buf)
  p.FPDFText_ClosePage(text)
  p.FPDF_ClosePage(page)
  return { text: read, isReadable: isReadable({ chars: count, unmapped, text: read, drawings }) }
}

/** Renders page `i` on white and reads it with Tesseract. */
function ocrPage(p: Pdfium, ocr: OcrEngine, doc: number, i: number): string {
  const page = p.FPDF_LoadPage(doc, i)
  const { width, height } = renderSize(p.FPDF_GetPageWidthF(page), p.FPDF_GetPageHeightF(page))
  const bitmap = p.FPDFBitmap_Create(width, height, 0)
  try {
    p.FPDFBitmap_FillRect(bitmap, 0, 0, width, height, 0xffffffff)
    p.FPDF_RenderPageBitmap(bitmap, page, 0, 0, width, height, 0, 0x01) // FPDF_ANNOT: stamps and form values too
    const stride = p.FPDFBitmap_GetStride(bitmap)
    const from = p.FPDFBitmap_GetBuffer(bitmap)
    const heap = p.pdfium.HEAPU8
    const rgba = new Uint8Array(width * height * 4)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const s = from + y * stride + x * 4 // PDFium writes BGRx
        const d = (y * width + x) * 4
        rgba[d] = heap[s + 2]!
        rgba[d + 1] = heap[s + 1]!
        rgba[d + 2] = heap[s]!
        rgba[d + 3] = 255
      }
    }
    ocr.loadImage({ width, height, data: rgba })
    return ocr.getText()
  } finally {
    p.FPDFBitmap_Destroy(bitmap)
    p.FPDF_ClosePage(page)
  }
}
