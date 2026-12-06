import type { On } from 'claude-code'

declare function setTimeout(fn: () => void, ms: number): unknown

/** Waits in real time, for work a mocked clock does not drive (compiling wasm, running OCR). */
export function pause(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/** A minimal PDF with one line of Helvetica text per page. */
export function pdf(pages: readonly string[], drawing = ''): string {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>']
  objs.push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`)
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  pages.forEach((t, i) => {
    const s = t ? `BT /F1 12 Tf 72 720 Td (${t}) Tj ET` : drawing
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`)
    objs.push(`<< /Length ${s.length} >>\nstream\n${s}\nendstream`)
  })
  let out = '%PDF-1.4\n'
  const offs: number[] = []
  objs.forEach((o, i) => {
    offs.push(out.length)
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  return `${out}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
}

/** The word HELL drawn as thick strokes: pixels to OCR, no text to extract. */
export const HELL = (() => {
  const glyphs: number[][][] = [
    [[0, 0, 0, 120], [70, 0, 70, 120], [0, 60, 70, 60]],
    [[70, 120, 0, 120], [0, 120, 0, 0], [0, 0, 70, 0], [0, 60, 55, 60]],
    [[0, 120, 0, 0], [0, 0, 70, 0]],
    [[0, 120, 0, 0], [0, 0, 70, 0]],
  ]
  const lines = glyphs.flatMap((g, i) => g.map(([x1, y1, x2, y2]) => `${100 + i * 110 + x1!} ${500 + y1!} m ${100 + i * 110 + x2!} ${500 + y2!} l S`))
  return `14 w 2 J ${lines.join(' ')}`
})()

export const LINE = 'The quick brown fox jumps over the lazy dog, again and again and again.'

/** Files in memory, and the Read input that reached the tool. */
export function world(on: On, files: Record<string, string>) {
  const read: string[] = []
  // Files hold one character per byte; the OCR model is found by its name.
  const file = (path: string) => files[path] ?? (path.endsWith('/ita.traineddata') ? files.model : undefined)
  const bytes = (path: string) => Uint8Array.from(file(path) ?? '', c => c.charCodeAt(0))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('fs.stat', (_, e) => ({ value: { kind: 'file', size: bytes(e.path).length, mtimeMs: 1, isLink: false } }))
  on('fs.exists', (_, e) => ({ value: file(e.path) !== undefined }))
  on('fs.write', (_, e) => {
    files[e.path] = e.text
    return { value: undefined }
  })
  on('fs.read', (_, e) => {
    const all = bytes(e.path)
    if (e.as !== 'bytes') return { value: files[e.path] ?? '' }
    const at = e.offset ?? 0
    const part = all.subarray(at, at + (e.length ?? all.length))
    let latin1 = ''
    for (let i = 0; i < part.length; i += 8192) latin1 += String.fromCharCode(...part.subarray(i, i + 8192))
    return { value: { base64: btoa(latin1) } }
  })
  on('tool.call', { tool: 'Read' }, (_, e) => {
    read.push(e.file_path)
    return { result: {} }
  })
  return read
}

/** Answers the OCR question with `label`, and lists the questions asked. */
export function answer(on: On, label: string): string[] {
  const asked: string[] = []
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    const q = e.questions[0]!.question
    asked.push(q)
    return { result: { questions: e.questions, answers: { [q]: label } } }
  })
  return asked
}
