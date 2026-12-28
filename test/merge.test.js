const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { PDFDocument } = require('pdf-lib');
const { mergePdfs } = require('../src/merge');

async function makePdf(file, widths) {
  const pdf = await PDFDocument.create();
  for (const width of widths) pdf.addPage([width, 500]);
  await fs.writeFile(file, await pdf.save());
}

test('une todas as páginas na ordem informada e substitui destino existente', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-pdf-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const first = path.join(dir, 'first.pdf');
  const second = path.join(dir, 'second.pdf');
  const output = path.join(dir, 'output.pdf');
  await makePdf(first, [100, 200]);
  await makePdf(second, [300]);
  await fs.writeFile(output, 'arquivo anterior');
  const progress = [];
  await mergePdfs([second, first], output, (value) => progress.push(value));
  const merged = await PDFDocument.load(await fs.readFile(output));
  assert.deepEqual(merged.getPages().map((page) => page.getWidth()), [300, 100, 200]);
  assert.deepEqual(progress, [{ current: 1, total: 2 }, { current: 2, total: 2 }]);
  assert.deepEqual((await fs.readdir(dir)).sort(), ['first.pdf', 'output.pdf', 'second.pdf']);
});

test('rejeita entrada inválida sem sobrescrever o destino', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-pdf-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const first = path.join(dir, 'first.pdf');
  const invalid = path.join(dir, 'invalido.pdf');
  const output = path.join(dir, 'output.pdf');
  await makePdf(first, [100]);
  await fs.writeFile(invalid, 'não é um PDF');
  await fs.writeFile(output, 'arquivo anterior');
  await assert.rejects(mergePdfs([first, invalid], output), /invalido\.pdf/);
  assert.equal(await fs.readFile(output, 'utf8'), 'arquivo anterior');
  await assert.rejects(mergePdfs([first], output), /pelo menos dois/);
});

test('processa a união em segundo plano, inclusive quando o destino é uma entrada', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-pdf-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const first = path.join(dir, 'first.pdf');
  const second = path.join(dir, 'second.pdf');
  await makePdf(first, [100]);
  await makePdf(second, [200]);
  const messages = await new Promise((resolve, reject) => {
    const result = [];
    const worker = new Worker(path.join(__dirname, '..', 'src', 'merge-worker.js'), {
      workerData: { inputs: [first, second], output: first }
    });
    worker.on('message', (message) => result.push(message));
    worker.on('error', reject);
    worker.on('exit', (code) => code === 0 ? resolve(result) : reject(new Error(`Worker encerrado: ${code}`)));
  });
  assert.equal(messages.at(-1).type, 'done');
  const merged = await PDFDocument.load(await fs.readFile(first));
  assert.deepEqual(merged.getPages().map((page) => page.getWidth()), [100, 200]);
});
