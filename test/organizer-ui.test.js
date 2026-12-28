const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { PDFDocument } = require('pdf-lib');

test('organiza e salva páginas pela interface Electron', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-organizer-ui-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'original.pdf');
  const output = path.join(dir, 'organizado.pdf');
  const pdf = await PDFDocument.create();
  pdf.addPage([100, 150]);
  pdf.addPage([200, 250]);
  pdf.addPage([300, 350]);
  const original = await pdf.save();
  await fs.writeFile(input, original);
  const result = await new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, '..', 'test-support', 'organizer-harness.cjs'), input, output], { env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => { stdout += data; });
    child.stderr.on('data', (data) => { stderr += data; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`Teste Electron falhou (${code}): ${stderr}\n${stdout}`));
      const line = stdout.split(/\r?\n/).find((item) => item.startsWith('RESULT:'));
      if (!line) return reject(new Error(`Resultado não encontrado: ${stderr}\n${stdout}`));
      resolve(JSON.parse(line.slice('RESULT:'.length)));
    });
  });
  assert.deepEqual(result.order, ['Original 3', 'Original 2']);
  assert.equal(result.cannotRemoveLast, true);
  assert.equal(result.discarded, 1);
  assert.equal(result.detail, '2 páginas');
  const organized = await PDFDocument.load(await fs.readFile(output));
  assert.deepEqual(organized.getPages().map((page) => [page.getWidth(), page.getHeight(), page.getRotation().angle]),
    [[300, 350, 90], [200, 250, 0]]);
  assert.deepEqual(await fs.readFile(input), Buffer.from(original));
});
