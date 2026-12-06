// Writes tests/fixtures/model.js: the bundled OCR model as base64, split in modules the engine
// accepts (under 1 MiB each), for tests/ocr.test.ts. Run it once before `claude plugin test .`.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const root = new URL('..', import.meta.url).pathname
const base64 = readFileSync(`${root}hooks/vendor/ita.traineddata`).toString('base64')
const size = 900_000
const parts = Array.from({ length: Math.ceil(base64.length / size) }, (_, i) => base64.slice(i * size, (i + 1) * size))
mkdirSync(`${root}tests/fixtures`, { recursive: true })
parts.forEach((part, i) => writeFileSync(`${root}tests/fixtures/model${i}.js`, `export const PART = "${part}"\n`))
const imports = parts.map((_, i) => `import { PART as P${i} } from './model${i}.js'\n`).join('')
writeFileSync(`${root}tests/fixtures/model.js`, `${imports}export const MODEL = ${parts.map((_, i) => `P${i}`).join(' + ')}\n`)
writeFileSync(`${root}tests/fixtures/model.d.ts`, 'export const MODEL: string\n')
