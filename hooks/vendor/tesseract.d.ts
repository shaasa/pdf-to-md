import type { EngineInterface } from 'claude-code'

/** The part of tesseract-wasm's OCREngine pdf-to-md uses. */
export type OcrEngine = {
  loadModel: (model: Uint8Array) => void
  loadImage: (image: { width: number; height: number; data: Uint8Array }) => void
  getText: () => string
}

export function loadTesseract($: EngineInterface): Promise<OcrEngine>
