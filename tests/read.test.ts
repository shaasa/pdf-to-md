import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

/** A minimal PDF with one line of Helvetica text per page. */
function pdf(pages: readonly string[], drawing = ''): string {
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

const LINE = 'The quick brown fox jumps over the lazy dog, again and again and again.'

/** Files in memory, and the Read input that reached the tool. */
function world(on: On, files: Record<string, string>) {
  const read: string[] = []
  const bytes = (path: string) => new TextEncoder().encode(files[path] ?? '')
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: '/data' } }))
  on('fs.stat', (_, e) => ({ value: { kind: 'file', size: bytes(e.path).length, mtimeMs: 1, isLink: false } }))
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.write', (_, e) => {
    files[e.path] = e.text
    return { value: undefined }
  })
  on('fs.read', (_, e) => {
    const all = bytes(e.path)
    if (e.as !== 'bytes') return { value: files[e.path] ?? '' }
    const at = e.offset ?? 0
    return { value: { base64: btoa(String.fromCharCode(...all.subarray(at, at + (e.length ?? all.length)))) } }
  })
  on('tool.call', { tool: 'Read' }, (_, e) => {
    read.push(e.file_path)
    return { result: {} }
  })
  return read
}

test('a PDF with text is read as its Markdown', async ($, on) => {
  const files: Record<string, string> = { '/w/doc.pdf': pdf([LINE, `Seconda pagina: ${LINE}`]) }
  const read = world(on, files)
  await $.tool.call({ tool: 'Read', file_path: '/w/doc.pdf', pages: '1-2' })

  expect(read[0]).toMatch(/^\/data\/cache\/doc-[0-9a-f]+\.md$/)
  expect(files[read[0]!]).toContain('## Page 2')
  expect(files[read[0]!]).toContain(`Seconda pagina: ${LINE}`)
})

test('a PDF with no text is read as it is', async ($, on) => {
  const read = world(on, { '/w/scan.pdf': pdf(['']) })
  await $.tool.call({ tool: 'Read', file_path: '/w/scan.pdf' })

  expect(read).toEqual(['/w/scan.pdf'])
})

test('a damaged PDF is read as it is', async ($, on) => {
  const read = world(on, { '/w/broken.pdf': 'not a pdf' })
  await $.tool.call({ tool: 'Read', file_path: '/w/broken.pdf' })

  expect(read).toEqual(['/w/broken.pdf'])
})

test('a PDF with a page of pictures alone is read as it is', async ($, on) => {
  const read = world(on, { '/w/annex.pdf': pdf([`${LINE} ${LINE}`, ''], '0 0 300 300 re f') })
  await $.tool.call({ tool: 'Read', file_path: '/w/annex.pdf' })

  expect(read).toEqual(['/w/annex.pdf'])
})
