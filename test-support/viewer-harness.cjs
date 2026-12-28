const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const filePath = process.argv[2];
const file = { path: filePath, name: path.basename(filePath), size: 100 };
ipcMain.handle('select-files', () => ({ files: [file], rejected: [] }));
ipcMain.handle('select-viewer-file', () => file);
ipcMain.handle('read-viewer-file', (_event, target) => {
  if (target === 'invalid.pdf') return Buffer.from('not a pdf');
  return fs.readFile(target);
});

app.whenReady().then(async () => {
  const timeout = setTimeout(() => {
    console.error('Tempo esgotado durante o teste do visualizador.');
    app.exit(1);
  }, 30000);
  try {
    const window = new BrowserWindow({
      show: false,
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
          if (Date.now() > end) throw new Error('Tempo esgotado aguardando visualização.');
          await new Promise(resolve => setTimeout(resolve, 50));
        }
      };
      const canvas = document.querySelector('#pdf-canvas');
      const pixel = () => [...canvas.getContext('2d').getImageData(10, 10, 1, 1).data];
      const hasWhiteText = () => {
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] > 240 && pixels[i + 1] > 240 && pixels[i + 2] > 240 && pixels[i + 3] > 0) return true;
        }
        return false;
      };
      document.querySelector('#nav-viewer').click();
      document.querySelector('#open-pdf').click();
      await waitFor(() => !canvas.hidden && pixel()[0] > 200 && pixel()[2] < 30 && hasWhiteText());
      document.querySelector('#next-page').click();
      await waitFor(() => pixel()[2] > 200 && pixel()[0] < 30);
      document.querySelector('#zoom-in').click();
      await waitFor(() => document.querySelector('#zoom-indicator').textContent === '125%');
      const independent = {
        page: document.querySelector('#page-indicator').textContent,
        zoom: document.querySelector('#zoom-indicator').textContent
      };
      document.querySelector('#nav-merge').click();
      document.querySelector('#select-files').click();
      await waitFor(() => document.querySelector('#file-list button'));
      document.querySelector('#file-list button').click();
      await waitFor(() => !document.querySelector('#viewer-screen').hidden &&
        document.querySelector('#page-indicator').textContent === '1 / 2' && !canvas.hidden);
      const integrated = document.querySelector('#viewer-filename').textContent;
      window.dispatchEvent(new CustomEvent('open-pdf-viewer', {
        detail: { path: 'invalid.pdf', name: 'invalid.pdf' }
      }));
      await waitFor(() => document.querySelector('#viewer-notice').classList.contains('error'));
      return { independent, integrated, error: document.querySelector('#viewer-notice').textContent };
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
