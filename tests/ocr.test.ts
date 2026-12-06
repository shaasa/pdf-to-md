import { expect, mock, test } from 'claude-code/testing'
import { OCR_YES } from '../hooks/logic'
// Made by `node scripts/test-model.mjs`, and not committed: the OCR model as base64, in modules under 1 MiB.
import { MODEL } from './fixtures/model.js'
import { answer, HELL, LINE, pause, pdf, world } from './helpers'

test('a scanned PDF, accepted, is transcribed by OCR and the model is told where', { timeoutMs: 60_000 }, async ($, on) => {
  const files: Record<string, string> = { '/w/annex.pdf': pdf([`${LINE} ${LINE}`, ''], HELL), model: atob(MODEL) }
  const read = world(on, files)
  answer(on, OCR_YES)
  const clock = mock.clock(on)
  const told: string[] = []
  const status: (string | undefined)[] = []
  on('ui.status', (_, e) => {
    status.push(e.text)
    return { value: undefined }
  })
  on('prompt.submit', (_, e) => {
    told.push(e.text)
    return { text: e.text }
  })
  const first = await $.tool.call({ tool: 'Read', file_path: '/w/annex.pdf' })
  expect('deny' in first && first.deny).toContain('being transcribed')
  expect(read).toEqual([])

  for (let i = 0; i < 400 && told.length === 0; i++) {
    await clock.advance(10)
    await pause(100)
  }
  expect(told[0]).toMatch(/ready at \/data\/cache\/annex-[0-9a-f]+\.ocr\.md/)
  const md = files[told[0]!.match(/at (\S+\.ocr\.md)/)![1]!]!
  expect(md).toContain('## Page 2 (OCR)')
  expect(md).toContain('HELL')
  expect(status.at(-1)).toBe('pdf-to-md: OCR of annex.pdf done, 1 page')
  await clock.advance(20_000)
  expect(status.at(-1)).toBe(undefined)

  await $.tool.call({ tool: 'Read', file_path: '/w/annex.pdf' })
  await $.tool.call({ tool: 'Read', file_path: '/w/annex.pdf', pages: '2' })
  expect(read).toEqual([told[0]!.match(/at (\S+\.ocr\.md)/)![1]!, '/w/annex.pdf'])
})
