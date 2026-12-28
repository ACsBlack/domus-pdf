const { PDFDocument, PDFDict, PDFHexString, PDFName, StandardFonts, degrees, rgb } = require('pdf-lib');
const { savePdf } = require('./save-pdf');

const TYPES = new Set(['text', 'checkbox', 'dropdown', 'radio', 'signature']);

function validateField(field, pageCount) {
  if (!field || !TYPES.has(field.type) || !Number.isInteger(field.page) ||
      field.page < 0 || field.page >= pageCount ||
      typeof field.name !== 'string' || !field.name.trim() || field.name.includes('.') ||
      !Array.isArray(field.rect) || field.rect.length !== 4 ||
      field.rect.some((value) => typeof value !== 'number' || !Number.isFinite(value)) ||
      field.rect[2] - field.rect[0] < 5 || field.rect[3] - field.rect[1] < 5 ||
      ![0, 90, 180, 270].includes(field.rotation)) {
    throw new Error('Os dados de um campo são inválidos.');
  }
  if (field.type === 'dropdown' &&
      (!Array.isArray(field.options) || field.options.length < 2 ||
       field.options.some((option) => typeof option !== 'string' || !option.trim()) ||
       new Set(field.options).size !== field.options.length)) {
    throw new Error('A lista precisa de pelo menos duas opções diferentes.');
  }
  if (field.type === 'radio' && (typeof field.value !== 'string' || !field.value.trim())) {
    throw new Error('Informe o valor de cada opção do grupo.');
  }
}

function addSignature(document, form, page, field) {
  const context = document.context;
  const width = field.rect[2] - field.rect[0];
  const height = field.rect[3] - field.rect[1];
  const appearance = context.register(context.flateStream(
    `q 0.1 0.45 0.3 RG 0.8 w 0.4 0.4 ${width - 0.8} ${height - 0.8} re S Q`,
    { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, width, height] }
  ));
  const widget = context.obj({
    Type: 'Annot', Subtype: 'Widget', FT: 'Sig', Rect: field.rect,
    P: page.ref, F: 4, T: PDFHexString.fromText(field.name), AP: { N: appearance }
  });
  const ref = context.register(widget);
  form.acroForm.addField(ref);
  page.node.addAnnot(ref);
  form.acroForm.dict.set(PDFName.of('SigFlags'), context.obj(3));
}

async function prepareForm(bytes, fields, output) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || !Array.isArray(fields) || !fields.length ||
      typeof output !== 'string' || !output) throw new Error('Os dados do formulário são inválidos.');
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const acro = document.catalog.lookup(PDFName.of('AcroForm'));
  if (acro instanceof PDFDict && acro.has(PDFName.of('XFA'))) {
    throw new Error('Formulários XFA não são suportados; o arquivo original não foi alterado.');
  }
  const pages = document.getPages();
  const form = document.getForm();
  const existing = new Set(form.getFields().map((field) => field.getName()));
  const names = new Map();
  for (const field of fields) {
    validateField(field, pages.length);
    if (existing.has(field.name)) throw new Error(`O campo "${field.name}" já existe no PDF.`);
    const previous = names.get(field.name);
    if (previous && (previous.type !== 'radio' || field.type !== 'radio' || previous.values.has(field.value))) {
      throw new Error(`O nome ou valor do campo "${field.name}" está duplicado.`);
    }
    if (!previous) names.set(field.name, { type: field.type, values: new Set() });
    if (field.type === 'radio') names.get(field.name).values.add(field.value);
  }
  for (const [name, group] of names) {
    if (group.type === 'radio' && group.values.size < 2) {
      throw new Error(`O grupo "${name}" precisa de pelo menos duas opções.`);
    }
  }
  const groups = new Map();
  const font = await document.embedFont(StandardFonts.Helvetica);
  for (const field of fields) {
    const page = pages[field.page];
    if (field.type === 'signature') {
      addSignature(document, form, page, field);
      continue;
    }
    const [left, bottom, right, top] = field.rect;
    const options = { x: left + 0.4, y: bottom + 0.4, width: right - left - 0.8, height: top - bottom - 0.8,
      borderWidth: 0.8, borderColor: rgb(0.1, 0.45, 0.3), backgroundColor: undefined, rotate: degrees(0) };
    let pdfField;
    if (field.type === 'text') {
      pdfField = form.createTextField(field.name);
      pdfField.addToPage(page, options);
    } else if (field.type === 'checkbox') {
      pdfField = form.createCheckBox(field.name);
      pdfField.addToPage(page, options);
    } else if (field.type === 'dropdown') {
      pdfField = form.createDropdown(field.name);
      pdfField.addOptions(field.options);
      pdfField.addToPage(page, options);
    } else {
      if (!groups.has(field.name)) groups.set(field.name, form.createRadioGroup(field.name));
      pdfField = groups.get(field.name);
      pdfField.addOptionToPage(field.value, page, options);
    }
    const widget = pdfField.acroField.getWidgets().at(-1);
    const appearance = widget.getOrCreateAppearanceCharacteristics();
    appearance.dict.delete(PDFName.of('BG'));
    appearance.setRotation(field.rotation);
    if (field.type === 'text' || field.type === 'dropdown') pdfField.updateAppearances(font);
    else pdfField.updateAppearances();
  }
  await savePdf(output, await document.save({ updateFieldAppearances: false }));
}

module.exports = { prepareForm };
