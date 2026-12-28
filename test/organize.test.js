const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { PDFDocument, PDFName, PDFNumber, StandardFonts, degrees } = require('pdf-lib');
const { organizePdf } = require('../src/organize');

async function fixture() {
  const document = await PDFDocument.create();
  document.setTitle('Documento de teste');
  document.addPage([300, 400]);
  document.addPage([500, 600]).setRotation(degrees(270));
  document.addPage([700, 800]).setRotation(degrees(0));
  const page = document.getPage(0);
  page.drawText('Página com fonte herdada', { x: 20, y: 100, font: await document.embedFont(StandardFonts.Helvetica) });
  const parent = page.node.Parent();
  const mediaBox = PDFName.of('MediaBox');
  parent.set(mediaBox, page.node.get(mediaBox));
  page.node.delete(mediaBox);
  const resources = PDFName.of('Resources');
  parent.set(resources, page.node.get(resources));
  page.node.delete(resources);
  parent.set(PDFName.of('Rotate'), PDFNumber.of(90));
  page.node.delete(PDFName.of('Rotate'));
  return document.save();
}

test('reordena, remove e gira páginas preservando propriedades herdadas e metadados', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-organize-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const output = path.join(dir, 'resultado.pdf');
  await organizePdf(await fixture(), [{ index: 2, rotation: 90 }, { index: 0, rotation: 90 }], output);
  const result = await PDFDocument.load(await fs.readFile(output));
  assert.equal(result.getTitle(), 'Documento de teste');
  assert.deepEqual(result.getPages().map((page) => [page.getWidth(), page.getHeight(), page.getRotation().angle]),
    [[700, 800, 90], [300, 400, 180]]);
  assert.ok(result.getPage(1).node.Resources().lookup(PDFName.of('Font')));
  assert.deepEqual(await fs.readdir(dir), ['resultado.pdf']);
});

test('rejeita alterações inválidas e preserva o destino existente', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-organize-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const output = path.join(dir, 'resultado.pdf');
  const bytes = await fixture();
  await fs.writeFile(output, 'arquivo anterior');
  for (const pages of [[], [{ index: 0, rotation: 45 }], [{ index: 3, rotation: 0 }],
    [{ index: 1, rotation: 0 }, { index: 1, rotation: 90 }]]) {
    await assert.rejects(organizePdf(bytes, pages, output));
    assert.equal(await fs.readFile(output, 'utf8'), 'arquivo anterior');
  }
  await assert.rejects(organizePdf(new Uint8Array([1, 2, 3]), [{ index: 0, rotation: 0 }], output), /PDF/);
});
