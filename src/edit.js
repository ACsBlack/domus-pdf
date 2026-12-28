const { PDFDocument, PDFHexString, StandardFonts, degrees, rgb } = require('pdf-lib');
const { savePdf } = require('./save-pdf');

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

function rectangle(values) {
  if (!Array.isArray(values) || values.length !== 4 || values.some((value) => !finite(value)) ||
      values[0] >= values[2] || values[1] >= values[3]) {
    throw new Error('A posição da anotação é inválida.');
  }
  return values;
}

function addAnnotation(document, page, edit) {
  const [left, bottom, right, top] = rectangle(edit.rect);
  const width = right - left;
  const height = top - bottom;
  const context = document.context;
  let appearance;
  let annotation;
  if (edit.type === 'highlight') {
    if (!Array.isArray(edit.quads) || edit.quads.length !== 8 || edit.quads.some((value) => !finite(value))) {
      throw new Error('A posição do destaque é inválida.');
    }
    appearance = context.flateStream(
      `q /Highlight gs 1 0.88 0.15 rg 0 0 ${width} ${height} re f Q`,
      { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, width, height],
        Resources: { ExtGState: { Highlight: { Type: 'ExtGState', ca: 0.35, CA: 0.35, BM: 'Multiply' } } } }
    );
    annotation = {
      Type: 'Annot', Subtype: 'Highlight', Rect: edit.rect, QuadPoints: edit.quads,
      C: [1, 0.88, 0.15], CA: 0.35, F: 4
    };
  } else {
    if (typeof edit.text !== 'string' || !edit.text.trim()) throw new Error('A anotação não pode estar vazia.');
    appearance = context.flateStream(
      `q 0.10 0.48 0.36 rg 0 0 ${width} ${height} re f 1 1 1 RG 1.2 w ${width * 0.22} ${height * 0.68} m ${width * 0.78} ${height * 0.68} l ${width * 0.78} ${height * 0.37} l ${width * 0.48} ${height * 0.37} l ${width * 0.32} ${height * 0.23} l ${width * 0.32} ${height * 0.37} l ${width * 0.22} ${height * 0.37} l h S Q`,
      { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, width, height] }
    );
    annotation = {
      Type: 'Annot', Subtype: 'Text', Rect: edit.rect, Contents: PDFHexString.fromText(edit.text),
      Name: 'Comment', C: [0.1, 0.48, 0.36], F: 4
    };
  }
  const appearanceRef = context.register(appearance);
  annotation.AP = { N: appearanceRef };
  page.node.addAnnot(context.register(context.obj(annotation)));
}

async function editPdf(bytes, edits, output) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || !Array.isArray(edits) || !edits.length) {
    throw new Error('Os dados para edição são inválidos.');
  }
  if (typeof output !== 'string' || !output) throw new Error('Escolha onde salvar o PDF.');
  let document;
  try {
    document = await PDFDocument.load(bytes);
  } catch (error) {
    throw new Error('Não foi possível ler o PDF. Verifique se o arquivo é válido e não está protegido por senha.', { cause: error });
  }
  const pages = document.getPages();
  let font;
  for (const edit of edits) {
    if (!edit || !Number.isInteger(edit.page) || edit.page < 0 || edit.page >= pages.length) {
      throw new Error('A página indicada para edição é inválida.');
    }
    const page = pages[edit.page];
    if (edit.type === 'text') {
      if (typeof edit.text !== 'string' || !edit.text.trim() || /[\r\n]/.test(edit.text) ||
          !finite(edit.x) || !finite(edit.y) || !finite(edit.size) || edit.size < 6 || edit.size > 96 ||
          ![0, 90, 180, 270].includes(edit.rotation)) {
        throw new Error('O texto ou sua posição é inválido.');
      }
      if (!font) font = await document.embedFont(StandardFonts.Helvetica);
      try {
        font.encodeText(edit.text);
      } catch (error) {
        throw new Error('O texto contém caracteres não suportados pela fonte disponível.', { cause: error });
      }
      page.drawText(edit.text, {
        x: edit.x, y: edit.y, size: edit.size, font, rotate: degrees(edit.rotation), color: rgb(0.08, 0.18, 0.13)
      });
    } else if (edit.type === 'image') {
      if (!(edit.bytes instanceof Uint8Array) || !edit.bytes.length ||
          !['png', 'jpeg'].includes(edit.format) ||
          !finite(edit.x) || !finite(edit.y) || !finite(edit.width) || !finite(edit.height) ||
          edit.width <= 0 || edit.height <= 0 || ![0, 90, 180, 270].includes(edit.rotation)) {
        throw new Error('A imagem ou sua posição é inválida.');
      }
      let image;
      try {
        image = edit.format === 'png' ? await document.embedPng(edit.bytes) : await document.embedJpg(edit.bytes);
      } catch (error) {
        throw new Error('Não foi possível ler a imagem. Use um arquivo PNG ou JPEG válido.', { cause: error });
      }
      page.drawImage(image, {
        x: edit.x, y: edit.y, width: edit.width, height: edit.height, rotate: degrees(edit.rotation)
      });
    } else if (edit.type === 'note' || edit.type === 'highlight') {
      addAnnotation(document, page, edit);
    } else {
      throw new Error('O tipo de edição não é suportado.');
    }
  }
  await savePdf(output, await document.save());
}

module.exports = { editPdf };
