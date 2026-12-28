const fs = require('node:fs/promises');
const path = require('node:path');
const { PDFDocument } = require('pdf-lib');
const { savePdf } = require('./save-pdf');

async function mergePdfs(inputs, output, onProgress = () => {}) {
  if (!Array.isArray(inputs) || inputs.length < 2) {
    throw new Error('Selecione pelo menos dois arquivos PDF.');
  }
  if (!output || typeof output !== 'string') {
    throw new Error('Escolha onde salvar o PDF.');
  }

  const merged = await PDFDocument.create();
  for (let index = 0; index < inputs.length; index += 1) {
    const input = inputs[index];
    try {
      const bytes = await fs.readFile(input);
      const source = await PDFDocument.load(bytes);
      const pages = await merged.copyPages(source, source.getPageIndices());
      for (const page of pages) merged.addPage(page);
    } catch (error) {
      throw new Error(`Não foi possível ler "${path.basename(input)}". Verifique se é um PDF válido e não está protegido por senha.`, { cause: error });
    }
    onProgress({ current: index + 1, total: inputs.length });
  }

  await savePdf(output, await merged.save());
}

module.exports = { mergePdfs };
