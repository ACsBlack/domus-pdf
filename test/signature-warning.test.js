const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { PDFDocument } = require('pdf-lib');

const handlers = new Map();
let response = 0;
let warnings = [];
let destinations = [];
let saveDialogCalls = 0;
const electron = {
  app: { whenReady: () => ({ then: () => {} }), on: () => {} },
  ipcMain: { handle: (name, handler) => handlers.set(name, handler), on: () => {} },
  dialog: {
    showMessageBox: async (_window, options) => {
      warnings.push(options);
      return { response };
    },
    showSaveDialog: async () => {
      saveDialogCalls += 1;
      return { canceled: false, filePath: destinations.shift() };
    }
  }
};
const originalLoad = Module._load;
try {
  Module._load = function (request, ...args) {
    return request === 'electron' ? electron : originalLoad.call(this, request, ...args);
  };
  require('../src/main');
} finally {
  Module._load = originalLoad;
}

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-signature-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 300]);
  const bytes = await pdf.save();
  const input = path.join(dir, 'original.pdf');
  await fs.writeFile(input, bytes);
  warnings = [];
  destinations = [];
  saveDialogCalls = 0;
  return { dir, input, bytes };
}

test('cancelar o aviso impede operações que alteram o PDF antes de escolher um destino', async (t) => {
  const { dir, input, bytes } = await fixture(t);
  const destination = path.join(dir, 'existente.pdf');
  await fs.writeFile(destination, 'conteúdo anterior');
  destinations = [destination, destination];
  response = 0;
  const event = { sender: { isDestroyed: () => false, send: () => {} } };
  assert.deepEqual(await handlers.get('merge-files')(event, [input, input]), { canceled: true });
  assert.deepEqual(await handlers.get('save-organized-pdf')(event, input, bytes, [{ index: 0, rotation: 90 }]), { canceled: true });
  assert.deepEqual(await handlers.get('save-edited-pdf')(event, input, bytes, [{ type: 'text', page: 0, text: 'Teste', size: 12, x: 10, y: 10, rotation: 0 }]), { canceled: true });
  assert.deepEqual(await handlers.get('save-prepared-form')(event, input, bytes, [{ type: 'text', name: 'nome', page: 0, rect: [10, 10, 100, 30], rotation: 0 }]), { canceled: true });
  assert.equal(saveDialogCalls, 0);
  assert.equal(await fs.readFile(destination, 'utf8'), 'conteúdo anterior');
  assert.equal(warnings.length, 4);
  for (const warning of warnings) {
    assert.match(warning.detail, /assinaturas não serão válidas/);
    assert.equal(warning.defaultId, 0);
    assert.equal(warning.cancelId, 0);
  }
});

test('confirmar o aviso permite unir, organizar, editar e preparar formulário', async (t) => {
  const { dir, input, bytes } = await fixture(t);
  const merged = path.join(dir, 'unido.pdf');
  const organized = path.join(dir, 'organizado.pdf');
  const edited = path.join(dir, 'editado.pdf');
  const prepared = path.join(dir, 'formulario.pdf');
  destinations = [merged, organized, edited, prepared];
  response = 1;
  const event = { sender: { isDestroyed: () => false, send: () => {} } };
  assert.deepEqual(await handlers.get('merge-files')(event, [input, input]), { canceled: false, output: merged });
  assert.deepEqual(await handlers.get('save-organized-pdf')(event, input, bytes, [{ index: 0, rotation: 90 }]), { canceled: false, output: organized });
  assert.deepEqual(await handlers.get('save-edited-pdf')(event, input, bytes, [{ type: 'text', page: 0, text: 'Teste', size: 12, x: 10, y: 10, rotation: 0 }]), { canceled: false, output: edited });
  assert.deepEqual(await handlers.get('save-prepared-form')(event, input, bytes, [{ type: 'text', name: 'nome', page: 0, rect: [10, 10, 100, 30], rotation: 0 }]), { canceled: false, output: prepared });
  assert.equal((await PDFDocument.load(await fs.readFile(merged))).getPageCount(), 2);
  assert.equal((await PDFDocument.load(await fs.readFile(organized))).getPage(0).getRotation().angle, 90);
  assert.equal((await PDFDocument.load(await fs.readFile(edited))).getPageCount(), 1);
  assert.equal((await PDFDocument.load(await fs.readFile(prepared))).getForm().getTextField('nome').getName(), 'nome');
  assert.equal(warnings.length, 4);
});
