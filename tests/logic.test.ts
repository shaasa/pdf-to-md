import { expect, test } from 'claude-code/testing'
import { cacheName, isPdf, isReadable, MIN_TEXT, ocrQuestion, progress, renderSize, toMarkdown } from '../hooks/logic'

test('only .pdf paths count', () => {
  expect(isPdf('/a/Atto di compravendita.PDF')).toBe(true)
  expect(isPdf('/a/notes.md')).toBe(false)
})

test('pages become one section each', () => {
  const page = 'x'.repeat(MIN_TEXT)
  expect(toMarkdown('a.pdf', [page, ' two\r\n'])).toBe(`# a.pdf\n\n## Page 1\n\n${page}\n\n## Page 2\n\ntwo\n`)
})

test('a scan, with next to no text, gives nothing', () => {
  expect(toMarkdown('scan.pdf', ['', '  ', 'p. 1'])).toBeUndefined()
})

test('the cache name follows the file version', () => {
  const a = cacheName('/d/Atto di compravendita.pdf', 10, 1)
  expect(a).toMatch(/^Atto_di_compravendita-[0-9a-f]+\.md$/)
  expect(cacheName('/d/Atto di compravendita.pdf', 10, 2)).not.toBe(a)
})

test('a page is readable unless its text is unmapped, or it is a picture', () => {
  const text = 'Repertorio numero, raccolta numero'
  expect(isReadable({ chars: 100, unmapped: 5, text, drawings: 3 })).toBe(true)
  expect(isReadable({ chars: 100, unmapped: 85, text, drawings: 3 })).toBe(false)
  expect(isReadable({ chars: 1, unmapped: 0, text: ' ', drawings: 1 })).toBe(false)
  expect(isReadable({ chars: 0, unmapped: 0, text: '', drawings: 0 })).toBe(true)
})

test('pages read by OCR are marked', () => {
  const page = 'x'.repeat(MIN_TEXT)
  expect(toMarkdown('a.pdf', [page, 'scan'], new Set([1]))).toContain('## Page 2 (OCR)\n\nscan')
  expect(cacheName('/d/a.pdf', 1, 1, 'ocr')).toMatch(/\.ocr\.md$/)
})

test('pages render at 300 dpi, large ones capped in pixels', () => {
  expect(renderSize(595, 842)).toEqual({ width: 2479, height: 3508 })
  const big = renderSize(2384, 3370) // A0
  expect(big.width * big.height).toBeLessThanOrEqual(9_000_100)
})

test('the question says how many pages need OCR', () => {
  expect(ocrQuestion('a.pdf', 19, 19)).toContain('all 19 pages')
  expect(ocrQuestion('a.pdf', 10, 19)).toContain('10 of its 19 pages')
})

test('the progress bar fills with the pages done', () => {
  expect(progress(1, 19)).toBe('▱▱▱▱▱▱▱▱▱▱ 1/19')
  expect(progress(8, 19)).toBe('▰▰▰▰▱▱▱▱▱▱ 8/19')
  expect(progress(1, 1)).toBe('▱▱▱▱▱▱▱▱▱▱ 1/1')
})
