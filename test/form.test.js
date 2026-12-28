const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { PDFDocument, PDFName } = require('pdf-lib');
const { prepareForm } = require('../src/form');

test('cria campos interativos preservando os campos existentes e o original', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-form-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 400]);
  doc.getForm().createTextField('existente').addToPage(page);
  const original = await doc.save();
  const output = path.join(dir, 'resultado.pdf');
  const make = (type, name, extra = {}) => ({ type, name, page: 0, rect: [20, 20, 120, 45], rotation: 0, ...extra });
  await prepareForm(original, [
    make('text', 'nome'), make('checkbox', 'aceite'), make('dropdown', 'opcao', { options: ['Sim', 'Não'] }),
    make('radio', 'grupo', { value: 'A' }), make('radio', 'grupo', { value: 'B', rect: [20, 60, 35, 75] }),
    make('signature', 'assinatura')
  ], output);
  const result = await PDFDocument.load(await fs.readFile(output));
  const form = result.getForm();
  assert.deepEqual(form.getFields().map((field) => field.getName()).sort(),
    ['aceite', 'assinatura', 'existente', 'grupo', 'nome', 'opcao']);
  assert.deepEqual(form.getDropdown('opcao').getOptions(), ['Sim', 'Não']);
  assert.deepEqual(form.getRadioGroup('grupo').getOptions(), ['A', 'B']);
  assert.equal(form.getSignature('assinatura').acroField.dict.lookup(PDFName.of('FT')).toString(), '/Sig');
});

test('rejeita campos inválidos antes de substituir o destino', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-form-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const doc = await PDFDocument.create();
  doc.addPage([200, 300]);
  const original = await doc.save();
  const output = path.join(dir, 'resultado.pdf');
  await fs.writeFile(output, 'preservado');
  const field = { type: 'radio', name: 'grupo', page: 0, rect: [0, 0, 20, 20], rotation: 0, value: 'A' };
  await assert.rejects(prepareForm(original, [field], output), /pelo menos duas/);
  await assert.rejects(prepareForm(original, [{ ...field, type: 'dropdown', options: ['Sim'] }], output), /pelo menos duas/);
  assert.equal(await fs.readFile(output, 'utf8'), 'preservado');
});

test('recusa formulário XFA sem remover seus dados nem substituir o destino', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-form-xfa-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const doc = await PDFDocument.create();
  doc.addPage([200, 300]);
  doc.getForm().acroForm.dict.set(PDFName.of('XFA'), doc.context.obj('fixture'));
  const original = await doc.save({ updateFieldAppearances: false });
  const output = path.join(dir, 'resultado.pdf');
  await fs.writeFile(output, 'preservado');
  await assert.rejects(prepareForm(original, [{ type: 'text', name: 'nome', page: 0, rect: [10, 10, 100, 30], rotation: 0 }], output), /XFA/);
  assert.equal(await fs.readFile(output, 'utf8'), 'preservado');
});
