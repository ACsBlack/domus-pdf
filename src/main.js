const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

let mainWindow;
let merging = false;
let organizing = false;
let editing = false;
let preparing = false;
let recognizing = false;
let launchPdf = process.argv.slice(app.isPackaged ? 1 : 2)
  .find((argument) => typeof argument === 'string' && path.extname(argument).toLowerCase() === '.pdf');

function samePath(first, second) {
  const normalize = (filePath) => process.platform === 'win32'
    ? path.resolve(filePath).toLowerCase() : path.resolve(filePath);
  return normalize(first) === normalize(second);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 880,
    minHeight: 650,
    backgroundColor: '#f6f7fb',
    autoHideMenuBar: true,
    title: 'Domus PDF',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      title: 'Descartar alterações?',
      message: 'Existem alterações não salvas ou uma operação em andamento.',
      detail: 'Se fechar o aplicativo agora, elas poderão ser perdidas.',
      buttons: ['Continuar no aplicativo', 'Fechar mesmo assim'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    });
    if (choice === 1) event.preventDefault();
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

async function describeFiles(paths) {
  const files = [];
  const rejected = [];
  for (const filePath of paths) {
    try {
      const stats = await fs.stat(filePath);
      if (!stats.isFile() || path.extname(filePath).toLowerCase() !== '.pdf') {
        rejected.push(path.basename(filePath));
        continue;
      }
      files.push({ path: filePath, name: path.basename(filePath), size: stats.size });
    } catch {
      rejected.push(path.basename(filePath));
    }
  }
  return { files, rejected };
}

ipcMain.on('viewer-ready', async (event) => {
  if (!mainWindow || event.sender !== mainWindow.webContents || !launchPdf) return;
  const filePath = path.resolve(launchPdf);
  launchPdf = null;
  const { files } = await describeFiles([filePath]);
  if (event.sender.isDestroyed()) return;
  if (files.length) event.sender.send('open-launch-pdf', { file: files[0] });
  else event.sender.send('open-launch-pdf', { error: `Não foi possível acessar o arquivo PDF: ${path.basename(filePath)}` });
});

ipcMain.handle('select-files', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Selecionar arquivos PDF',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Arquivos PDF', extensions: ['pdf'] }]
  });
  return describeFiles(result.filePaths);
});

ipcMain.handle('select-viewer-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Abrir PDF',
    properties: ['openFile'],
    filters: [{ name: 'Arquivos PDF', extensions: ['pdf'] }]
  });
  if (result.canceled || !result.filePaths.length) return null;
  const { files, rejected } = await describeFiles(result.filePaths);
  if (rejected.length) throw new Error('Não foi possível acessar o arquivo selecionado.');
  return files[0];
});

ipcMain.handle('read-viewer-file', async (_event, filePath) => {
  if (typeof filePath !== 'string' || path.extname(filePath).toLowerCase() !== '.pdf') {
    throw new Error('Selecione um arquivo PDF válido.');
  }
  return fs.readFile(filePath);
});

ipcMain.handle('describe-files', async (_event, paths) => {
  if (!Array.isArray(paths) || paths.some((item) => typeof item !== 'string')) {
    throw new Error('Lista de arquivos inválida.');
  }
  return describeFiles(paths);
});

ipcMain.handle('confirm-discard-organization', async () => {
  const result = await dialog.showMessageBox(mainWindow, {
    type: 'warning',
    title: 'Descartar alterações?',
    message: 'Você tem alterações que ainda não foram salvas.',
    detail: 'Ao abrir outro arquivo, as alterações atuais serão descartadas.',
    buttons: ['Cancelar', 'Descartar alterações'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  });
  return result.response === 1;
});

async function confirmSignatureWarning() {
  const result = await dialog.showMessageBox(mainWindow, {
    type: 'warning',
    title: 'Atenção às assinaturas digitais',
    message: 'Esta operação pode invalidar assinaturas digitais.',
    detail: 'Se houver PDFs assinados, suas assinaturas não serão válidas no arquivo gerado. Na união, escolher um original como destino também o substituirá. Deseja continuar?',
    buttons: ['Cancelar', 'Continuar'],
    defaultId: 0,
    cancelId: 0,
    noLink: true
  });
  return result.response === 1;
}

ipcMain.handle('save-organized-pdf', async (_event, source, bytes, pages) => {
  if (organizing) throw new Error('Já existe um salvamento em andamento.');
  if (typeof source !== 'string' || path.extname(source).toLowerCase() !== '.pdf' ||
      !(bytes instanceof Uint8Array) || !bytes.length || !Array.isArray(pages) || !pages.length) {
    throw new Error('Os dados do PDF são inválidos.');
  }
  organizing = true;
  try {
    if (!await confirmSignatureWarning()) return { canceled: true };
    const sourcePath = path.parse(source);
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar PDF organizado',
      defaultPath: path.join(sourcePath.dir, `${sourcePath.name}-organizado.pdf`),
      filters: [{ name: 'Arquivo PDF', extensions: ['pdf'] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    if (path.extname(result.filePath).toLowerCase() !== '.pdf') {
      throw new Error('O nome do arquivo de destino deve terminar em .pdf.');
    }
    if (samePath(result.filePath, source)) {
      throw new Error('Escolha outro arquivo para manter o PDF original intacto.');
    }
    const output = result.filePath;
    await new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'organize-worker.js'), {
        workerData: { bytes, pages, output }
      });
      let completed = false;
      worker.on('message', (message) => {
        completed = true;
        if (message.type === 'done') resolve();
        else reject(new Error(message.message || 'Não foi possível organizar o PDF.'));
      });
      worker.on('error', reject);
      worker.on('exit', (code) => {
        if (!completed) reject(new Error(`O salvamento foi interrompido (código ${code}).`));
      });
    });
    return { canceled: false, output };
  } finally {
    organizing = false;
  }
});

ipcMain.handle('save-edited-pdf', async (_event, source, bytes, edits) => {
  if (editing) throw new Error('Já existe um salvamento em andamento.');
  if (typeof source !== 'string' || path.extname(source).toLowerCase() !== '.pdf' ||
      !(bytes instanceof Uint8Array) || !bytes.length || !Array.isArray(edits) || !edits.length) {
    throw new Error('Os dados do PDF são inválidos.');
  }
  editing = true;
  try {
    if (!await confirmSignatureWarning()) return { canceled: true };
    const sourcePath = path.parse(source);
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar PDF editado',
      defaultPath: path.join(sourcePath.dir, `${sourcePath.name}-editado.pdf`),
      filters: [{ name: 'Arquivo PDF', extensions: ['pdf'] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    if (path.extname(result.filePath).toLowerCase() !== '.pdf') {
      throw new Error('O nome do arquivo de destino deve terminar em .pdf.');
    }
    if (samePath(result.filePath, source)) {
      throw new Error('Escolha outro arquivo para manter o PDF original intacto.');
    }
    const output = result.filePath;
    await new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'edit-worker.js'), {
        workerData: { bytes, edits, output }
      });
      let completed = false;
      worker.on('message', (message) => {
        completed = true;
        if (message.type === 'done') resolve();
        else reject(new Error(message.message || 'Não foi possível editar o PDF.'));
      });
      worker.on('error', reject);
      worker.on('exit', (code) => {
        if (!completed) reject(new Error(`O salvamento foi interrompido (código ${code}).`));
      });
    });
    return { canceled: false, output };
  } finally {
    editing = false;
  }
});

ipcMain.handle('save-prepared-form', async (_event, source, bytes, fields) => {
  if (preparing) throw new Error('Já existe um salvamento em andamento.');
  if (typeof source !== 'string' || path.extname(source).toLowerCase() !== '.pdf' ||
      !(bytes instanceof Uint8Array) || !bytes.length || !Array.isArray(fields) || !fields.length) {
    throw new Error('Os dados do formulário são inválidos.');
  }
  preparing = true;
  try {
    if (!await confirmSignatureWarning()) return { canceled: true };
    const sourcePath = path.parse(source);
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar formulário',
      defaultPath: path.join(sourcePath.dir, `${sourcePath.name}-formulario.pdf`),
      filters: [{ name: 'Arquivo PDF', extensions: ['pdf'] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    if (path.extname(result.filePath).toLowerCase() !== '.pdf') throw new Error('O destino deve terminar em .pdf.');
    if (samePath(result.filePath, source)) throw new Error('Escolha outro arquivo para manter o PDF original intacto.');
    const output = result.filePath;
    await new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'form-worker.js'), { workerData: { bytes, fields, output } });
      let completed = false;
      worker.on('message', (message) => {
        completed = true;
        if (message.type === 'done') resolve();
        else reject(new Error(message.message || 'Não foi possível preparar o formulário.'));
      });
      worker.on('error', reject);
      worker.on('exit', (code) => {
        if (!completed) reject(new Error(`O salvamento foi interrompido (código ${code}).`));
      });
    });
    return { canceled: false, output };
  } finally {
    preparing = false;
  }
});

ipcMain.handle('recognize-form-page', async (_event, image) => {
  if (recognizing) throw new Error('O reconhecimento já está em andamento.');
  if (!(image instanceof Uint8Array) || !image.length || image.length > 32 * 1024 * 1024) {
    throw new Error('A imagem da página é inválida ou muito grande para reconhecimento.');
  }
  recognizing = true;
  try {
    return await new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'form-ocr-worker.js'), { workerData: { image } });
      let completed = false;
      worker.on('message', (message) => {
        completed = true;
        if (message.type === 'done') resolve(message.lines);
        else reject(new Error(message.message || 'Não foi possível reconhecer a página.'));
      });
      worker.on('error', reject);
      worker.on('exit', (code) => {
        if (!completed) reject(new Error(`O reconhecimento foi interrompido (código ${code}).`));
      });
    });
  } finally {
    recognizing = false;
  }
});

ipcMain.handle('open-gov-signer', () => shell.openExternal('https://www.gov.br/assina'));

ipcMain.handle('merge-files', async (event, inputs) => {
  if (merging) throw new Error('Já existe uma união em andamento.');
  if (!Array.isArray(inputs) || inputs.length < 2 || inputs.some((item) => typeof item !== 'string' || path.extname(item).toLowerCase() !== '.pdf')) {
    throw new Error('Selecione pelo menos dois arquivos PDF válidos.');
  }
  merging = true;
  try {
    if (!await confirmSignatureWarning()) return { canceled: true };
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Salvar PDF unido',
      defaultPath: 'documentos-unidos.pdf',
      filters: [{ name: 'Arquivo PDF', extensions: ['pdf'] }]
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    if (path.extname(result.filePath).toLowerCase() !== '.pdf') {
      throw new Error('O nome do arquivo de destino deve terminar em .pdf.');
    }
    const output = result.filePath;

    await new Promise((resolve, reject) => {
      const worker = new Worker(path.join(__dirname, 'merge-worker.js'), {
        workerData: { inputs, output }
      });
      let completed = false;
      worker.on('message', (message) => {
        if (message.type === 'progress') {
          if (!event.sender.isDestroyed()) event.sender.send('merge-progress', message);
        } else if (message.type === 'done') {
          completed = true;
          resolve();
        } else if (message.type === 'error') {
          completed = true;
          reject(new Error(message.message));
        }
      });
      worker.on('error', reject);
      worker.on('exit', (code) => {
        if (!completed) reject(new Error(`A união foi interrompida (código ${code}).`));
      });
    });
    return { canceled: false, output };
  } finally {
    merging = false;
  }
});

ipcMain.handle('show-in-folder', (_event, filePath) => {
  if (typeof filePath !== 'string') throw new Error('Caminho inválido.');
  shell.showItemInFolder(filePath);
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
