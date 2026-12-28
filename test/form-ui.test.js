const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { PDFDocument } = require('pdf-lib');

test('detecta texto em página digitalizada, revisa e salva campos pela interface', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'domus-form-ui-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'original.pdf');
  const output = path.join(dir, 'formulario.pdf');
  const result = await new Promise((resolve, reject) => {
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const child = spawn(require('electron'), [path.join(__dirname, '..', 'test-support', 'form-harness.cjs'), source, output], { env });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (data) => { stdout += data; });
    child.stderr.on('data', (data) => { stderr += data; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`Teste Electron falhou (${code}): ${stderr}\n${stdout}`));
      const line = stdout.split(/\r?\n/).find((item) => item.startsWith('RESULT:'));
      if (!line) return reject(new Error(`Resultado não encontrado: ${stderr}\n${stdout}`));
      resolve(JSON.parse(line.slice(7)));
    });
  });
  assert.ok(result.detected > 0);
  assert.ok(result.originalIntact);
  for (const type of ['Tx', 'Btn', 'Ch', 'Sig']) assert.ok(result.first.includes(type), `Campo ausente: ${type}`);
  assert.equal(result.second[0].type, 'Tx');
  const rect = result.second[0].rect;
  rect.forEach((value, index) => assert.ok(Math.abs(value - result.expected[index]) < 0.01));
  assert.ok(result.checkboxOutline > 0, 'Caixa de seleção sem contorno visível');
  assert.ok(result.signatureOutline > 0, 'Campo de assinatura sem contorno visível');
  const pdf = await PDFDocument.load(await fs.readFile(output));
  const form = pdf.getForm();
  assert.equal(form.getFields().length, 6);
  form.getCheckBox('aceite').check();
  form.getDropdown('escolha').select('Não');
  form.getRadioGroup('grupo').select('Segunda');
  const filled = await PDFDocument.load(await pdf.save());
  assert.equal(filled.getForm().getCheckBox('aceite').isChecked(), true);
  assert.deepEqual(filled.getForm().getDropdown('escolha').getSelected(), ['Não']);
  assert.equal(filled.getForm().getRadioGroup('grupo').getSelected(), 'Segunda');
});
