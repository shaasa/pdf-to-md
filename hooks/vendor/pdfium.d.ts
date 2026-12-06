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
  FPDF_GetPageWidthF: (page: number) => number
  FPDF_GetPageHeightF: (page: number) => number
  FPDF_RenderPageBitmap: (bitmap: number, page: number, x: number, y: number, w: number, h: number, rotate: number, flags: number) => void
  FPDFBitmap_Create: (width: number, height: number, alpha: number) => number
  FPDFBitmap_FillRect: (bitmap: number, left: number, top: number, width: number, height: number, color: number) => boolean
  FPDFBitmap_GetBuffer: (bitmap: number) => number
  FPDFBitmap_GetStride: (bitmap: number) => number
  FPDFBitmap_Destroy: (bitmap: number) => void
  FPDFPage_CountObjects: (page: number) => number
  FPDFPage_GetObject: (page: number, index: number) => number
  FPDFPageObj_GetType: (object: number) => number
  FPDFText_LoadPage: (page: number) => number
  FPDFText_ClosePage: (text: number) => void
  FPDFText_CountChars: (text: number) => number
  FPDFText_HasUnicodeMapError: (text: number, index: number) => number
  FPDFText_GetText: (text: number, start: number, count: number, out: number) => number
}

export function loadPdfium($: EngineInterface): Promise<Pdfium>
