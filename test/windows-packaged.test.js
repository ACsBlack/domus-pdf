const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { PDFDocument } = require('pdf-lib');

test('executável empacotado abre PDF e executa OCR local', async (t) => {
  if (process.platform !== 'win32') return t.skip('Teste específico do Windows.');
  const exe = path.join(__dirname, '..', 'dist', 'Domus PDF-win32-x64', 'Domus PDF.exe');
  try { await fs.access(exe); } catch { return t.skip('Gere o executável para testar o pacote.'); }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus pacote '));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 300]);
  const input = path.join(dir, 'arquivo de teste.pdf');
  await fs.writeFile(input, await pdf.save());
  const result = await new Promise((resolve, reject) => {
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
    const child = spawn(require('electron'), [path.join(__dirname, '..', 'test-support', 'packaged-launch-probe.cjs'), exe, input, path.join(dir, 'perfil')], { env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => { stdout += data; });
    child.stderr.on('data', (data) => { stderr += data; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`Teste do pacote falhou (${code}): ${stderr}\n${stdout}`));
      const line = stdout.split(/\r?\n/).find((item) => item.startsWith('RESULT:'));
      if (!line) return reject(new Error(`Resultado não encontrado: ${stderr}\n${stdout}`));
      resolve(JSON.parse(line.slice(7)));
    });
  });
  assert.equal(result.name, 'arquivo de teste.pdf');
  assert.match(result.ocr, /Nome/i);
});
