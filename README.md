# pdf-to-md

A Claude Code mod: when Claude opens a PDF with the `Read` tool, it reads Markdown text extracted from that PDF instead of the PDF itself. Drag a PDF into the terminal, mention it, or let Claude find one: the conversion happens on its own.

The text is extracted on your machine by [PDFium](https://pdfium.googlesource.com/pdfium/) (the PDF engine in Chrome), and scanned pages can be transcribed by [Tesseract](https://github.com/tesseract-ocr/tesseract) OCR if you agree: both are compiled to WebAssembly and shipped inside the mod. Nothing else to install, and nothing is sent anywhere.

## Install

At the prompt of a terminal session:

```
/plugin install pdf-to-md --marketplace shaasa/pdf-to-md
```

From a shell:

```
claude plugin install pdf-to-md --marketplace shaasa/pdf-to-md
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add marketplace with `shaasa/pdf-to-md`, then Add plugin.

## How it works

- A `tool.call` hook on `Read` sees a path ending in `.pdf`.
- It extracts each page's text with PDFium. When every page's text can be trusted, it writes `# <file name>` followed by one `## Page N` section per page, and `Read` opens that Markdown. Its `offset` and `limit` still apply; the `pages` argument is dropped, as the whole text is there.
- The Markdown is cached in the plugin's data folder (`CLAUDE_PLUGIN_DATA/cache`), keyed by the PDF's path, size and date: reading the same PDF again reuses it, and a changed PDF is converted again.

## Scanned pages and OCR

A page's text cannot be trusted when:

- it draws something but holds next to no text: a scanned page or a picture, say an annex to a contract;
- PDFium flags over a tenth of its characters as having no Unicode mapping: the PDF's fonts give no way back to the letters, and the text would come out as gibberish. Notarial deeds often look like this.

For such a PDF the mod asks first, once per file and session: transcribe those pages with OCR, which may be inaccurate and can take a few minutes, or send the PDF as it is.

- **Send the PDF as it is**: `Read` opens the PDF, as without the mod, and the question is not asked again for that file in the session.
- **Transcribe with OCR**: Claude is told the transcription is under way, and it runs in the background with no time limit. A toast says it has started, and the status line under the prompt shows a progress bar with the page it is on, then for 20 seconds how it ended. PDFium renders each of those pages at 300 dpi, capped at 9 million pixels for large-format pages, and [Tesseract](https://github.com/tesseract-ocr/tesseract) (WebAssembly, shipped inside the mod, with its Italian model) reads it. Pages whose text was fine keep it. When it is done, a message gives Claude the Markdown's path; pages read by OCR are headed `## Page N (OCR)`.
- Once transcribed, reading the PDF opens the Markdown. Reading it with `pages` opens the PDF itself, so Claude can still look at a plan, a stamp or a signature.

Images (PNG, JPEG) are left to Claude, which reads them better than OCR would.

## How many tokens it saves

Tokens added to the conversation by one read of the document, with and without the mod:

| Document | PDF as it is | Markdown | Saved |
| --- | ---: | ---: | ---: |
| 2 scanned pages with little text | 3,454 | 590 | 83% |
| `demo/Atto di esempio.pdf`: 2 pages of text, 2 scanned | 7,627 | 1,744 | 77% |
| A real deed, 19 pages of OCR | about 24,490* | 16,585 | about 32% |

\* Measured on a 19-page A4 test scan standing in for the deed's original PDF.

- **The less text on a page, the more you save.** A scanned page costs about 1,300–1,700 tokens as it is, however much it holds; its Markdown grows with the text.
- **Dense scans can cost more as Markdown**: from roughly 2,500–3,000 characters a page, by estimate from these figures.
- Extraction and OCR run on your machine and use no tokens. The mod's short messages when OCR starts and ends are not counted above.

Measured on 6 December 2026 with Claude Code 2.1.337 and Claude Opus 5.5, one read each. The Markdown was made by the mod beforehand.

## When Claude gets the PDF itself

The mod steps aside, and `Read` opens the PDF as usual, when:

- the PDF holds almost no text (fewer than 100 non-blank characters) and no page needs OCR, or the OCR found next to none;
- PDFium cannot open it (damaged, or locked by a password);
- it is larger than 64 MB;
- reading its text takes longer than Claude Code gives a hook (10 seconds);
- the OCR fails: Claude is told, and gets the PDF.

## Limits

- The output is plain text per page: headings and tables are not rebuilt.
- OCR is only as good as the scan: handwriting, stamps and faint copies come out poorly or not at all.
- The OCR model is Italian. It reads other languages in the Latin alphabet too, less well.
- The first PDF in a session loads PDFium (about 4.6 MB of WebAssembly), and the first OCR loads Tesseract and its model (about 4.5 MB): each takes a moment.

## Try it

`demo/Atto di esempio.pdf` is a sale deed with invented data: two pages of text, then a "scanned" land registry extract and a floor plan, both pictures. Ask Claude to read it: the text pages are converted at once, and the mod asks whether to transcribe the two scanned pages with OCR.

## Development

```
node scripts/test-model.mjs   # once: writes the OCR model the OCR test loads, under tests/fixtures (not committed)
claude plugin validate .
claude plugin test .
```

## Licenses

[MIT with the Commons Clause](LICENSE): use it, at work too, change it and share it, but do not sell it. Versions up to 0.2.1 stay under plain MIT. The bundled third-party parts below keep their own licenses.

The mod bundles PDFium as built by [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer) (`@embedpdf/pdfium` 2.15.1): `hooks/vendor/pdfium.wasm` and its glue `hooks/vendor/pdfium.js`, under `hooks/vendor/LICENSE.embedpdf` (MIT) and `hooks/vendor/LICENSE.pdfium` (PDFium's BSD-style license). The glue has four small changes for the mod's environment, each marked `pdf-to-md`: no `import.meta.url`, no CDN address, no UTF-16 `TextDecoder`, and a `loadPdfium` loader that compiles the bundled wasm.

For OCR it bundles [tesseract-wasm](https://github.com/robertknight/tesseract-wasm) 0.11.0 (`hooks/vendor/tesseract-core.wasm` and its glue `hooks/vendor/tesseract.js`, BSD-2-Clause, `hooks/vendor/LICENSE.tesseract-wasm`) and the Italian model from tessdata_fast (`hooks/vendor/ita.traineddata`, Apache-2.0).

The libraries PDFium compiles in (zlib, libpng, OpenJPEG, Little CMS, FreeType, libjpeg-turbo), those in tesseract-wasm (Tesseract, Leptonica, Comlink), and their licenses are in `THIRD_PARTY_NOTICES.md`.
