const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { PDFDocument, degrees } = require('pdf-lib');

const source = process.argv[2];
const output = process.argv[3];
let original;
ipcMain.handle('select-viewer-file', () => ({ path: source, name: path.basename(source) }));
ipcMain.handle('read-viewer-file', (_event, target) => fs.readFile(target));
ipcMain.handle('confirm-discard-organization', () => false);
function runWorker(name, data) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, '..', 'src', name), { workerData: data });
    let completed = false;
    worker.on('message', (message) => {
      completed = true;
      if (message.type === 'done') resolve(message);
      else reject(new Error(message.message));
    });
    worker.on('error', reject);
    worker.on('exit', (code) => { if (!completed) reject(new Error(`Worker encerrado: ${code}`)); });
  });
}
ipcMain.handle('recognize-form-page', async (_event, image) => (await runWorker('form-ocr-worker.js', { image })).lines);
ipcMain.handle('save-prepared-form', async (_event, _source, bytes, fields) => {
  await runWorker('form-worker.js', { bytes, fields, output });
  return { canceled: false, output };
});

app.whenReady().then(async () => {
  const timeout = setTimeout(() => { console.error('Tempo esgotado no teste do formulário.'); app.exit(1); }, 60000);
  try {
    const win = new BrowserWindow({
      show: false, width: 1440, height: 900,
      webPreferences: { preload: path.join(__dirname, '..', 'src', 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    await win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    const imageData = await win.webContents.executeJavaScript(`(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 600; canvas.height = 800;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 600, 800);
      ctx.fillStyle = 'black'; ctx.font = '36px Arial';
      ctx.fillText('Nome:', 40, 100);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      return [...new Uint8Array(await blob.arrayBuffer())];
    })()`);
    const pdf = await PDFDocument.create();
    const first = pdf.addPage([300, 400]);
    first.drawImage(await pdf.embedPng(Uint8Array.from(imageData)), { x: 0, y: 0, width: 300, height: 400 });
    const rotated = pdf.addPage([400, 300]);
    rotated.setRotation(degrees(90));
    rotated.setCropBox(20, 30, 300, 200);
    original = await pdf.save();
    await fs.writeFile(source, original);
    const outcome = await win.webContents.executeJavaScript(`(async () => {
      const waitFor = async (condition) => {
        const end = Date.now() + 45000;
        while (!condition()) {
          if (Date.now() > end) throw new Error('Tempo esgotado: ' + document.querySelector('#form-notice').textContent);
          await new Promise(resolve => setTimeout(resolve, 50));
        }
      };
      document.querySelector('#nav-form').click();
      if (!document.querySelector('#form-screen').getBoundingClientRect().width) throw new Error('Tela de formulário não está visível.');
      document.querySelector('#form-open').click();
      await waitFor(() => !document.querySelector('#form-next').disabled);
      document.querySelector('#form-detect').click();
      await waitFor(() => !document.querySelector('#form-detect').disabled);
      const detected = document.querySelectorAll('.form-mark.suggested').length;
      if (!detected) throw new Error('OCR não detectou o campo: ' + document.querySelector('#form-notice').textContent);
      document.querySelector('#form-save').click();
      if (!document.querySelector('#form-notice').textContent.includes('Aceite ou remova')) throw new Error('Salvou sem revisar a sugestão.');
      document.querySelector('.form-mark.suggested').click();
      document.querySelector('#form-accept').click();
      const overlay = document.querySelector('#form-overlay');
      overlay.setPointerCapture = () => {};
      const draw = (type, x, y, w, h) => {
        document.querySelector('#form-type').value = type;
        const rect = overlay.getBoundingClientRect();
        const fire = (kind, px, py) => overlay.dispatchEvent(new PointerEvent(kind, {
          bubbles: true, pointerId: 1, button: 0, clientX: rect.left + px, clientY: rect.top + py
        }));
        fire('pointerdown', x, y); fire('pointermove', x + w, y + h); fire('pointerup', x + w, y + h);
      };
      const property = (id, value) => {
        const element = document.querySelector('#form-' + id);
        element.value = value;
        element.dispatchEvent(new Event('input', { bubbles: true }));
      };
      draw('checkbox', 25, 100, 20, 20);
      const originalName = document.querySelector('#form-name').value;
      property('name', 'alteração pendente');
      document.querySelector('#form-revert').click();
      if (document.querySelector('#form-name').value !== originalName) throw new Error('Cancelamento das propriedades falhou.');
      property('name', 'aceite');
      document.querySelector('#form-save').click();
      if (!document.querySelector('#form-notice').textContent.includes('Aplique as propriedades')) throw new Error('Salvou propriedades não aplicadas.');
      document.querySelector('#form-apply').click();
      draw('dropdown', 25, 150, 100, 25);
      property('name', 'escolha');
      property('options', 'Sim\\nNão');
      document.querySelector('#form-apply').click();
      draw('radio', 25, 185, 20, 20);
      property('name', 'grupo');
      property('value', 'Primeira');
      document.querySelector('#form-apply').click();
      draw('radio', 60, 185, 20, 20);
      property('name', 'grupo');
      property('value', 'Segunda');
      document.querySelector('#form-apply').click();
      draw('signature', 25, 200, 150, 30);
      document.querySelector('#form-next').click();
      await waitFor(() => !document.querySelector('#form-previous').disabled);
      draw('text', 40, 80, 120, 25);
      document.querySelector('#form-save').click();
      await waitFor(() => document.querySelector('#form-notice').textContent.includes('salvo com sucesso'));
      const bytes = await window.domus.readViewerFile(${JSON.stringify(output)});
      const { loadPdf } = await import('./pdf-reader.js');
      const task = loadPdf(new Uint8Array(bytes));
      const doc = await task.promise;
      const firstPage = await doc.getPage(1);
      const firstAnnotations = await firstPage.getAnnotations();
      const secondPage = await doc.getPage(2);
      const secondAnnotations = await secondPage.getAnnotations();
      const view = secondPage.getViewport({ scale: 1 });
      const points = [view.convertToPdfPoint(40, 80), view.convertToPdfPoint(160, 105)];
      const expected = [Math.min(points[0][0], points[1][0]), Math.min(points[0][1], points[1][1]),
        Math.max(points[0][0], points[1][0]), Math.max(points[0][1], points[1][1])];
      const rendered = document.createElement('canvas');
      const firstViewport = firstPage.getViewport({ scale: 2 });
      rendered.width = firstViewport.width;
      rendered.height = firstViewport.height;
      await firstPage.render({ canvas: rendered, canvasContext: rendered.getContext('2d'), viewport: firstViewport }).promise;
      const ctx = rendered.getContext('2d');
      const greenPixels = (x, y, width, height) => {
        const pixels = ctx.getImageData(x * 2, y * 2, width * 2, height * 2).data;
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 1] > pixels[i] + 15 && pixels[i + 1] > pixels[i + 2]) count++;
        return count;
      };
      await task.destroy();
      return { detected, first: firstAnnotations.map(item => item.fieldType), second: secondAnnotations.map(item => ({ type: item.fieldType, rect: item.rect })), expected,
        checkboxOutline: greenPixels(24, 99, 22, 22), signatureOutline: greenPixels(24, 219, 152, 32) };
    })()`);
    outcome.originalIntact = Buffer.from(original).equals(await fs.readFile(source));
    console.log('RESULT:' + JSON.stringify(outcome));
    clearTimeout(timeout);
    app.exit(0);
  } catch (error) {
    console.error(error);
    clearTimeout(timeout);
    app.exit(1);
  }
});
