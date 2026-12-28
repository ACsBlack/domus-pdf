const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const source = process.argv[2];
const output = process.argv[3];
ipcMain.handle('select-viewer-file', () => ({ path: source, name: path.basename(source), size: 100 }));
ipcMain.handle('read-viewer-file', (_event, target) => fs.readFile(target));
ipcMain.handle('confirm-discard-organization', () => false);
ipcMain.handle('save-edited-pdf', (_event, input, bytes, edits) => new Promise((resolve, reject) => {
  if (input !== source) return reject(new Error('Arquivo de origem incorreto.'));
  const worker = new Worker(path.join(__dirname, '..', 'src', 'edit-worker.js'), {
    workerData: { bytes, edits, output }
  });
  worker.on('message', (message) => {
    if (message.type === 'done') resolve({ canceled: false, output });
    else reject(new Error(message.message));
  });
  worker.on('error', reject);
  worker.on('exit', (code) => { if (code !== 0) reject(new Error(`Worker encerrado: ${code}`)); });
}));

app.whenReady().then(async () => {
  const timeout = setTimeout(() => {
    console.error('Tempo esgotado durante o teste do editor.');
    app.exit(1);
  }, 30000);
  try {
    const window = new BrowserWindow({
      show: false,
      width: 1440,
      height: 900,
      webPreferences: {
        preload: path.join(__dirname, '..', 'src', 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    });
    await window.loadFile(path.join(__dirname, '..', 'src', 'index.html'));
    const result = await window.webContents.executeJavaScript(`(async () => {
      const waitFor = async (condition) => {
        const end = Date.now() + 15000;
        while (!condition()) {
          if (Date.now() > end) throw new Error('Tempo esgotado aguardando o editor.');
          await new Promise(resolve => setTimeout(resolve, 50));
        }
      };
      document.querySelector('#nav-editor').click();
      document.querySelector('#editor-open').click();
      await waitFor(() => !document.querySelector('#editor-next').disabled);
      const overlay = document.querySelector('#editor-overlay');
      overlay.setPointerCapture = () => {};
      const pointer = (kind, x, y) => {
        const bounds = overlay.getBoundingClientRect();
        overlay.dispatchEvent(new PointerEvent(kind, {
          bubbles: true, pointerId: 1, button: 0, clientX: bounds.left + x, clientY: bounds.top + y
        }));
      };
      const tool = (name) => document.querySelector('[data-tool="' + name + '"]').click();
      document.querySelector('#editor-text').value = 'Olá PDF';
      pointer('pointerdown', 40, 40);
      tool('note');
      document.querySelector('#editor-note').value = 'Revisar texto';
      pointer('pointerdown', 70, 120);
      tool('highlight');
      pointer('pointerdown', 40, 200);
      pointer('pointermove', 140, 220);
      pointer('pointerup', 140, 220);
      tool('image');
      const imageCanvas = document.createElement('canvas');
      imageCanvas.width = 20;
      imageCanvas.height = 10;
      imageCanvas.getContext('2d').fillRect(0, 0, 20, 10);
      const imageBlob = await new Promise(resolve => imageCanvas.toBlob(resolve, 'image/png'));
      const transfer = new DataTransfer();
      transfer.items.add(new File([imageBlob], 'imagem.png', { type: 'image/png' }));
      const input = document.querySelector('#editor-image');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#editor-image-width').value = '40';
      await new Promise(resolve => setTimeout(resolve, 500));
      pointer('pointerdown', 120, 270);
      if (document.querySelectorAll('.editor-mark.image').length !== 1) {
        throw new Error('Imagem não adicionada: ' + document.querySelector('#editor-notice').textContent);
      }
      document.querySelector('#editor-next').click();
      await waitFor(() => !document.querySelector('#editor-previous').disabled);
      tool('text');
      document.querySelector('#editor-text').value = 'Página girada';
      pointer('pointerdown', 35, 50);
      tool('highlight');
      pointer('pointerdown', 50, 150);
      pointer('pointermove', 130, 170);
      pointer('pointerup', 130, 170);
      tool('image');
      pointer('pointerdown', 130, 210);
      document.querySelector('#editor-next').click();
      await waitFor(() => document.querySelector('#editor-notice').textContent.includes('grande demais'));
      if (!document.querySelector('#editor-page').hidden) throw new Error('Página anterior visível após falha de renderização.');
      document.querySelector('#editor-previous').click();
      await waitFor(() => !document.querySelector('#editor-page').hidden);
      document.querySelector('#editor-save').click();
      await waitFor(() => document.querySelector('#editor-notice').textContent.includes('salvo com sucesso'));
      const data = await window.domus.readViewerFile(${JSON.stringify(output)});
      const { loadPdf } = await import('./pdf-reader.js');
      const task = loadPdf(new Uint8Array(data));
      const pdf = await task.promise;
      const first = await pdf.getPage(1);
      const second = await pdf.getPage(2);
      const firstText = (await first.getTextContent()).items.find(item => item.str === 'Olá PDF');
      const secondText = (await second.getTextContent()).items.find(item => item.str === 'Página girada');
      const expected = second.getViewport({ scale: 1 }).convertToPdfPoint(35, 66);
      const annotations = await first.getAnnotations();
      const outputCanvas = document.createElement('canvas');
      const outputViewport = second.getViewport({ scale: 1 });
      outputCanvas.width = outputViewport.width;
      outputCanvas.height = outputViewport.height;
      await second.render({ canvas: outputCanvas, canvasContext: outputCanvas.getContext('2d'), viewport: outputViewport }).promise;
      const pixel = (x, y) => [...outputCanvas.getContext('2d').getImageData(x, y, 1, 1).data];
      const result = {
        first: firstText && firstText.transform.slice(4, 6),
        second: secondText && secondText.transform.slice(4, 6),
        expected,
        annotations: annotations.map(item => ({ subtype: item.subtype, contents: item.contentsObj && item.contentsObj.str })),
        rotatedHighlight: pixel(70, 160),
        rotatedImage: pixel(150, 220),
        detail: document.querySelector('#editor-detail').textContent
      };
      await task.destroy();
      return result;
    })()`);
    console.log(`RESULT:${JSON.stringify(result)}`);
    clearTimeout(timeout);
    app.exit(0);
  } catch (error) {
    console.error(error);
    clearTimeout(timeout);
    app.exit(1);
  }
});
