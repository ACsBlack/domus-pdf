const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { PDFDocument, PDFName, degrees } = require('pdf-lib');

test('edita e salva PDF em páginas normais e giradas pela interface', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-editor-ui-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'original.pdf');
  const output = path.join(dir, 'editado.pdf');
  const pdf = await PDFDocument.create();
  pdf.addPage([300, 400]);
  pdf.addPage([400, 300]).setRotation(degrees(90));
  pdf.addPage([17000, 300]);
  const original = await pdf.save();
  await fs.writeFile(source, original);
  const result = await new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, '..', 'test-support', 'editor-harness.cjs'), source, output], { env });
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
  assert.deepEqual(result.first, [40, 344]);
  assert.deepEqual(result.second, result.expected);
  assert.ok(result.annotations.some((item) => item.subtype === 'Text' && item.contents === 'Revisar texto'));
  assert.ok(result.annotations.some((item) => item.subtype === 'Highlight'));
  assert.ok(result.rotatedHighlight[0] > 200 && result.rotatedHighlight[2] < 220, `Destaque: ${result.rotatedHighlight}`);
  assert.ok(result.rotatedImage[0] < 30 && result.rotatedImage[1] < 30 && result.rotatedImage[2] < 30, `Imagem: ${result.rotatedImage}`);
  assert.equal(result.detail, '3 páginas');
  const saved = await PDFDocument.load(await fs.readFile(output));
  assert.ok(saved.getPage(0).node.Resources().lookup(PDFName.of('XObject')));
  assert.deepEqual(await fs.readFile(source), Buffer.from(original));
});
