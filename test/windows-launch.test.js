const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { PDFDocument } = require('pdf-lib');

function openWithApplication(file) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, '..', 'test-support', 'windows-launch-harness.cjs'), file], { env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => { stdout += data; });
    child.stderr.on('data', (data) => { stderr += data; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`Abertura falhou (${code}): ${stderr}\n${stdout}`));
      const result = stdout.split(/\r?\n/).find((line) => line.startsWith('RESULT:'));
      if (!result) return reject(new Error(`Resultado não encontrado: ${stderr}\n${stdout}`));
      resolve(JSON.parse(result.slice(7)));
    });
  });
}

test('abre o PDF passado pelo Windows e informa arquivo inexistente', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus abrir pdf '));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'meu documento.pdf');
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 300]);
  await fs.writeFile(input, await pdf.save());
  const opened = await openWithApplication(input);
  assert.equal(opened.filename, 'meu documento.pdf');
  assert.equal(opened.page, '1 / 1');
  assert.equal(opened.error, '');
  const missing = await openWithApplication(path.join(dir, 'ausente.pdf'));
  assert.match(missing.error, /Não foi possível acessar o arquivo PDF: ausente\.pdf/);
});
