import * as pdfjs from '../node_modules/pdfjs-dist/build/pdf.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../node_modules/pdfjs-dist/build/pdf.worker.mjs', import.meta.url).href;

export function loadPdf(bytes) {
  return pdfjs.getDocument({
    data: bytes,
    isEvalSupported: false,
    cMapUrl: new URL('../node_modules/pdfjs-dist/cmaps/', import.meta.url).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).href,
    wasmUrl: new URL('../node_modules/pdfjs-dist/wasm/', import.meta.url).href
  });
}
