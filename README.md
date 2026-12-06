# pdf-to-md

A Claude Code mod: when Claude opens a PDF with the `Read` tool, it reads Markdown text extracted from that PDF instead of the PDF itself. Drag a PDF into the terminal, mention it, or let Claude find one: the conversion happens on its own.

The text is extracted on your machine by [PDFium](https://pdfium.googlesource.com/pdfium/) (the PDF engine in Chrome), compiled to WebAssembly and shipped inside the mod. Nothing else to install, and nothing is sent anywhere.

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
- It extracts each page's text with PDFium and writes `# <file name>` followed by one `## Page N` section per page.
- The Markdown is cached in the plugin's data folder (`CLAUDE_PLUGIN_DATA/cache`), keyed by the PDF's path, size and date: reading the same PDF again reuses it, and a changed PDF is converted again.
- `Read` then opens the Markdown. Its `offset` and `limit` still apply. The `pages` argument is dropped, as the whole text is there.

## When Claude gets the PDF itself

The mod steps aside, and `Read` opens the PDF as usual, when:

- the PDF holds almost no text (fewer than 100 non-blank characters), which is the case for scans: PDFium does no OCR;
- a page draws something but holds next to no text: a scanned page or a picture, say an annex to a contract;
- PDFium flags over a tenth of a page's characters as having no Unicode mapping: the PDF's fonts give no way back to the letters, and the text would come out as gibberish;
- PDFium cannot open it (damaged, or locked by a password);
- it is larger than 64 MB, or extraction takes over 20 seconds.

## Limits

- The output is plain text per page: headings and tables are not rebuilt.
- The 20 second limit is checked between pages, not inside one.
- The first PDF in a session loads PDFium (about 4.6 MB of WebAssembly), which takes a moment.

## Development

```
claude plugin validate .
claude plugin test .
```

## Licenses

The mod is MIT licensed (`LICENSE`). It bundles PDFium as built by [EmbedPDF](https://github.com/embedpdf/embed-pdf-viewer) (`@embedpdf/pdfium` 2.15.1): `hooks/vendor/pdfium.wasm` and its glue `hooks/vendor/pdfium.js`, under `hooks/vendor/LICENSE.embedpdf` (MIT) and `hooks/vendor/LICENSE.pdfium` (PDFium's BSD-style license). The glue has four small changes for the mod's environment, each marked `pdf-to-md`: no `import.meta.url`, no CDN address, no UTF-16 `TextDecoder`, and a `loadPdfium` loader that compiles the bundled wasm.

The libraries PDFium compiles in (zlib, libpng, OpenJPEG, Little CMS, FreeType, libjpeg-turbo) and their licenses are in `THIRD_PARTY_NOTICES.md`.
