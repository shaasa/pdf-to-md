import { expect, test } from 'claude-code/testing'
import { cacheName, isPdf, isReadable, MIN_TEXT, toMarkdown } from '../hooks/logic'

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
  expect(isReadable({ chars: 100, unmapped: 5, text, objects: 3 })).toBe(true)
  expect(isReadable({ chars: 100, unmapped: 85, text, objects: 3 })).toBe(false)
  expect(isReadable({ chars: 1, unmapped: 0, text: ' ', objects: 1 })).toBe(false)
  expect(isReadable({ chars: 0, unmapped: 0, text: '', objects: 0 })).toBe(true)
})
