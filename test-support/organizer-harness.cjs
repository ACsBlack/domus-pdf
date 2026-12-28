const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

const source = process.argv[2];
const output = process.argv[3];
let discarded = 0;
ipcMain.handle('select-viewer-file', () => ({ path: source, name: path.basename(source), size: 100 }));
ipcMain.handle('read-viewer-file', (_event, target) => fs.readFile(target));
ipcMain.handle('confirm-discard-organization', () => { discarded += 1; return false; });
ipcMain.handle('save-organized-pdf', (_event, input, bytes, pages) => new Promise((resolve, reject) => {
  if (input !== source) return reject(new Error('Arquivo de origem incorreto.'));
  const worker = new Worker(path.join(__dirname, '..', 'src', 'organize-worker.js'), {
    workerData: { bytes, pages, output }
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
    console.error('Tempo esgotado durante o teste do organizador.');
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
          if (Date.now() > end) throw new Error('Tempo esgotado aguardando o organizador.');
          await new Promise(resolve => setTimeout(resolve, 50));
        }
      };
      const click = (label) => document.querySelector('[aria-label="' + label + '"]').click();
      const cards = () => [...document.querySelectorAll('#organizer-list .page-card')];
      document.querySelector('#nav-organizer').click();
      document.querySelector('#organizer-open').click();
      await waitFor(() => cards().length === 3 && !cards()[0].querySelector('canvas').hidden);
      click('Mover página original 3 para antes');
      click('Mover página original 3 para antes');
      click('Girar página original 3');
      click('Remover página original 1');
      document.querySelector('#organizer-undo').click();
      click('Remover página original 1');
      click('Remover página original 3');
      const cannotRemoveLast = document.querySelector('[aria-label="Remover página original 2"]').disabled;
      document.querySelector('#organizer-undo').click();
      document.querySelector('#organizer-open').click();
      await new Promise(resolve => setTimeout(resolve, 100));
      const order = cards().map(card => card.querySelector('small').textContent);
      document.querySelector('#organizer-save').click();
      await waitFor(() => document.querySelector('#organizer-notice').textContent.includes('salvo com sucesso'));
      return { order, cannotRemoveLast, detail: document.querySelector('#organizer-detail').textContent };
    })()`);
    console.log(`RESULT:${JSON.stringify({ ...result, discarded })}`);
    clearTimeout(timeout);
    app.exit(0);
  } catch (error) {
    console.error(error);
    clearTimeout(timeout);
    app.exit(1);
  }
});
