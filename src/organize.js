const { PDFDocument, PDFName, PDFPageLeaf, degrees } = require('pdf-lib');
const { savePdf } = require('./save-pdf');

async function organizePdf(bytes, pages, output) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
    throw new Error('O conteúdo do PDF é inválido.');
  }
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error('O PDF deve manter pelo menos uma página.');
  }
  if (typeof output !== 'string' || !output) {
    throw new Error('Escolha onde salvar o PDF.');
  }

  let document;
  try {
    document = await PDFDocument.load(bytes);
  } catch (error) {
    throw new Error('Não foi possível ler o PDF. Verifique se o arquivo é válido e não está protegido por senha.', { cause: error });
  }
  const originalPages = document.getPages();
  const indices = new Set();
  for (const page of pages) {
    if (!page || !Number.isInteger(page.index) || page.index < 0 || page.index >= originalPages.length ||
        ![0, 90, 180, 270].includes(page.rotation) || indices.has(page.index)) {
      throw new Error('A organização das páginas é inválida.');
    }
    indices.add(page.index);
  }

  for (const page of originalPages) {
    // Keep inherited page properties when the page is moved to a different parent.
    for (const name of PDFPageLeaf.InheritableEntries) {
      const key = PDFName.of(name);
      const value = page.node.getInheritableAttribute(key);
      if (!page.node.get(key) && value) page.node.set(key, value);
    }
  }
  for (let index = originalPages.length - 1; index >= 0; index -= 1) document.removePage(index);
  for (const { index, rotation } of pages) {
    const page = originalPages[index];
    if (rotation) page.setRotation(degrees(((page.getRotation().angle + rotation) % 360 + 360) % 360));
    document.addPage(page);
  }
  await savePdf(output, await document.save());
}

module.exports = { organizePdf };
