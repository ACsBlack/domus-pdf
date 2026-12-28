const { parentPort, workerData } = require('node:worker_threads');
const { createWorker } = require('tesseract.js');
const language = require('@tesseract.js-data/por');

async function recognize() {
  const worker = await createWorker('por', 1, {
    langPath: language.langPath,
    gzip: language.gzip,
    cacheMethod: 'none'
  });
  try {
    const result = await worker.recognize(Buffer.from(workerData.image), {}, { blocks: true });
    const lines = [];
    for (const block of result.data.blocks || []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) lines.push({ text: line.text.trim(), bbox: line.bbox });
      }
    }
    return lines;
  } finally {
    await worker.terminate();
  }
}

recognize()
  .then((lines) => parentPort.postMessage({ type: 'done', lines }))
  .catch((error) => parentPort.postMessage({ type: 'error', message: error.message }));
