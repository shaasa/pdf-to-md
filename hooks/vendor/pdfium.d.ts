import type { EngineInterface } from 'claude-code'

/** The few PDFium calls pdf-to-md uses, as the embedpdf glue wraps them. */
export type Pdfium = {
  pdfium: {
    wasmExports: { malloc: (size: number) => number; free: (ptr: number) => void }
    HEAPU8: Uint8Array
    UTF16ToString: (ptr: number) => string
  }
  FPDF_LoadMemDocument: (ptr: number, size: number, password: string) => number
  FPDF_CloseDocument: (doc: number) => void
  FPDF_GetPageCount: (doc: number) => number
  FPDF_LoadPage: (doc: number, index: number) => number
  FPDF_ClosePage: (page: number) => void
  FPDFPage_CountObjects: (page: number) => number
  FPDFText_LoadPage: (page: number) => number
  FPDFText_ClosePage: (text: number) => void
  FPDFText_CountChars: (text: number) => number
  FPDFText_HasUnicodeMapError: (text: number, index: number) => number
  FPDFText_GetText: (text: number, start: number, count: number, out: number) => number
}

export function loadPdfium($: EngineInterface): Promise<Pdfium>
