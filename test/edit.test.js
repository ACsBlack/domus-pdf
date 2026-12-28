const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { PDFDocument, PDFName, PDFDict } = require('pdf-lib');
const { editPdf } = require('../src/edit');

const png = Uint8Array.from(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lWQAAAAASUVORK5CYII=',
  'base64'
));

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-edit-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const document = await PDFDocument.create();
  document.addPage([300, 400]);
  return { bytes: await document.save(), output: path.join(dir, 'editado.pdf') };
}

test('salva texto, imagem e anotações PDF de comentário e destaque', async (t) => {
  const { bytes, output } = await fixture(t);
  const edits = [
    { type: 'text', page: 0, text: 'Olá, mundo!', x: 20, y: 200, size: 16, rotation: 0 },
    { type: 'image', page: 0, bytes: png, format: 'png', x: 40, y: 100, width: 50, height: 50, rotation: 0 },
    { type: 'note', page: 0, text: 'Comentário importante', rect: [10, 10, 30, 30] },
    { type: 'highlight', page: 0, rect: [20, 220, 100, 235], quads: [20, 235, 100, 235, 20, 220, 100, 220] }
  ];
  await editPdf(bytes, edits, output);
  const document = await PDFDocument.load(await fs.readFile(output));
  const page = document.getPage(0);
  assert.ok(page.node.Resources().lookup(PDFName.of('Font')));
  assert.ok(page.node.Resources().lookup(PDFName.of('XObject')));
  const annots = page.node.Annots();
  assert.equal(annots.size(), 2);
  const note = annots.lookup(0, PDFDict);
  const highlight = annots.lookup(1, PDFDict);
  assert.equal(note.lookup(PDFName.of('Subtype')).toString(), '/Text');
  assert.equal(note.lookup(PDFName.of('Contents')).decodeText(), 'Comentário importante');
  assert.equal(highlight.lookup(PDFName.of('Subtype')).toString(), '/Highlight');
  assert.equal(highlight.lookup(PDFName.of('QuadPoints')).size(), 8);
  assert.ok(note.lookup(PDFName.of('AP')));
  assert.ok(highlight.lookup(PDFName.of('AP')));
});

test('recusa edições inválidas sem sobrescrever o destino', async (t) => {
  const { bytes, output } = await fixture(t);
  await fs.writeFile(output, 'arquivo anterior');
  const invalid = [
    [],
    [{ type: 'text', page: 0, text: 'abc', x: 1, y: 2, size: 16, rotation: 45 }],
    [{ type: 'note', page: 0, text: '', rect: [1, 1, 2, 2] }],
    [{ type: 'highlight', page: 0, rect: [1, 1, 2, 2], quads: [1, 2] }],
    [{ type: 'image', page: 0, bytes: new Uint8Array([1, 2]), format: 'png', x: 1, y: 1, width: 10, height: 10, rotation: 0 }]
  ];
  for (const edits of invalid) {
    await assert.rejects(editPdf(bytes, edits, output));
    assert.equal(await fs.readFile(output, 'utf8'), 'arquivo anterior');
  }
});
