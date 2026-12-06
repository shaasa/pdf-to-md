import { expect, mock, test } from 'claude-code/testing'
import { OCR_NO, OCR_YES } from '../hooks/logic'
import { answer, HELL, LINE, pause, pdf, world } from './helpers'

test('a PDF with text is read as its Markdown', async ($, on) => {
  const files: Record<string, string> = { '/w/doc.pdf': pdf([LINE, `Seconda pagina: ${LINE}`]) }
  const read = world(on, files)
  await $.tool.call({ tool: 'Read', file_path: '/w/doc.pdf', pages: '1-2' })

  expect(read[0]).toMatch(/^\/data\/cache\/doc-[0-9a-f]+\.md$/)
  expect(files[read[0]!]).toContain('## Page 2')
  expect(files[read[0]!]).toContain(`Seconda pagina: ${LINE}`)
})

test('a page with a page number alone is no scan', async ($, on) => {
  const files: Record<string, string> = { '/w/doc.pdf': pdf([`${LINE} ${LINE}`, '12']) }
  const read = world(on, files)
  const asked = answer(on, OCR_NO)
  await $.tool.call({ tool: 'Read', file_path: '/w/doc.pdf' })

  expect(asked).toEqual([])
  expect(read[0]).toMatch(/\.md$/)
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

test('a scanned PDF, declined, is sent as it is, and asked about once', async ($, on) => {
  const read = world(on, { '/w/annex.pdf': pdf([`${LINE} ${LINE}`, ''], HELL) })
  const asked = answer(on, OCR_NO)
  await $.tool.call({ tool: 'Read', file_path: '/w/annex.pdf' })
  await $.tool.call({ tool: 'Read', file_path: '/w/annex.pdf' })

  expect(read).toEqual(['/w/annex.pdf', '/w/annex.pdf'])
  expect(asked.length).toBe(1)
  expect(asked[0]).toContain('1 of its 2 pages')
})

test('an OCR that fails says so, and the PDF is then sent as it is', async ($, on) => {
  const read = world(on, { '/w/annex.pdf': pdf([`${LINE} ${LINE}`, ''], HELL) }) // no OCR model to load
  answer(on, OCR_YES)
  const clock = mock.clock(on)
  const told: string[] = []
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  await $.tool.call({ tool: 'Read', file_path: '/w/annex.pdf' })
  for (let i = 0; i < 100 && told.length === 0; i++) {
    await clock.advance(10)
    await pause(50)
  }
  await $.tool.call({ tool: 'Read', file_path: '/w/annex.pdf' })

  expect(told[0]).toContain('failed')
  expect(read).toEqual(['/w/annex.pdf'])
})
