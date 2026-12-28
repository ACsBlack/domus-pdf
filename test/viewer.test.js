const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

test('visualiza PDF independente e da lista, navega, amplia e informa arquivo inválido', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-viewer-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'visualizacao.pdf');
  const pdf = await PDFDocument.create();
  const first = pdf.addPage([200, 250]);
  first.drawRectangle({ x: 0, y: 0, width: 200, height: 250, color: rgb(1, 0, 0) });
  first.drawText('Texto de teste', { x: 20, y: 180, size: 20, font: await pdf.embedFont(StandardFonts.Helvetica), color: rgb(1, 1, 1) });
  pdf.addPage([200, 250]).drawRectangle({ x: 0, y: 0, width: 200, height: 250, color: rgb(0, 0, 1) });
  await fs.writeFile(input, await pdf.save());

  const result = await new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, '..', 'test-support', 'viewer-harness.cjs'), input], { env });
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
  assert.deepEqual(result.independent, { page: '2 / 2', zoom: '125%' });
  assert.equal(result.integrated, 'visualizacao.pdf');
  assert.match(result.error, /Não foi possível abrir o PDF/);
});
