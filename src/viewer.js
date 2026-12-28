import { loadPdf } from './pdf-reader.js';
import { showScreen } from './navigation.js';
const fileName = document.querySelector('#viewer-filename');
const fileDetail = document.querySelector('#viewer-file-detail');
const stage = document.querySelector('#viewer-stage');
const empty = document.querySelector('#viewer-empty');
const canvas = document.querySelector('#pdf-canvas');
const notice = document.querySelector('#viewer-notice');
const previous = document.querySelector('#previous-page');
const next = document.querySelector('#next-page');
const zoomOut = document.querySelector('#zoom-out');
const zoomIn = document.querySelector('#zoom-in');
const pageIndicator = document.querySelector('#page-indicator');
const zoomIndicator = document.querySelector('#zoom-indicator');
let loadingTask = null;
let documentPdf = null;
let currentPage = 1;
let zoom = 1;
let loadVersion = 0;
let renderVersion = 0;
let renderTask = null;

function setNotice(message, isError = false) {
  notice.textContent = message;
  notice.classList.toggle('error', isError);
  notice.hidden = !message;
}

function updateControls() {
  const ready = Boolean(documentPdf);
  previous.disabled = !ready || currentPage <= 1;
  next.disabled = !ready || currentPage >= documentPdf.numPages;
  zoomOut.disabled = !ready || zoom <= 0.5;
  zoomIn.disabled = !ready || zoom >= 2.5;
  pageIndicator.textContent = ready ? `${currentPage} / ${documentPdf.numPages}` : '0 / 0';
  zoomIndicator.textContent = `${Math.round(zoom * 100)}%`;
}

async function renderPage() {
  const revision = ++renderVersion;
  const oldTask = renderTask;
  if (oldTask) oldTask.cancel();
  try {
    if (oldTask) {
      try {
        await oldTask.promise;
      } catch (error) {
        if (error.name !== 'RenderingCancelledException') throw error;
      }
    }
    if (revision !== renderVersion || !documentPdf) return;
    const page = await documentPdf.getPage(currentPage);
    if (revision !== renderVersion) return;
    const viewport = page.getViewport({ scale: zoom });
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    if (viewport.width * pixelRatio > 16384 || viewport.height * pixelRatio > 16384 ||
        viewport.width * viewport.height * pixelRatio * pixelRatio > 64000000) {
      throw new Error('Esta página é grande demais para o zoom selecionado. Reduza o zoom.');
    }
    canvas.width = Math.floor(viewport.width * pixelRatio);
    canvas.height = Math.floor(viewport.height * pixelRatio);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    renderTask = page.render({
      canvas,
      canvasContext: canvas.getContext('2d'),
      viewport,
      transform: pixelRatio === 1 ? null : [pixelRatio, 0, 0, pixelRatio, 0, 0]
    });
    await renderTask.promise;
    if (revision !== renderVersion) return;
    canvas.hidden = false;
    empty.hidden = true;
    stage.scrollTop = 0;
    setNotice('');
  } catch (error) {
    if (revision === renderVersion && error.name !== 'RenderingCancelledException') {
      canvas.hidden = true;
      setNotice(`Não foi possível mostrar a página: ${error.message}`, true);
    }
  }
}

async function openFile(file) {
  showScreen('viewer');
  const version = ++loadVersion;
  renderVersion += 1;
  if (renderTask) renderTask.cancel();
  const previousTask = loadingTask;
  documentPdf = null;
  loadingTask = null;
  renderTask = null;
  currentPage = 1;
  zoom = 1;
  canvas.hidden = true;
  empty.hidden = true;
  fileName.textContent = file.name;
  fileDetail.textContent = 'Abrindo documento...';
  setNotice('Abrindo PDF...');
  updateControls();
  if (previousTask) {
    try {
      await previousTask.destroy();
    } catch (error) {
      console.error('Não foi possível liberar o PDF anterior:', error);
    }
  }
  if (version !== loadVersion) return;
  try {
    const bytes = await window.domus.readViewerFile(file.path);
    if (version !== loadVersion) return;
    loadingTask = loadPdf(new Uint8Array(bytes));
    const loaded = await loadingTask.promise;
    if (version !== loadVersion) return;
    if (!loaded.numPages) throw new Error('O documento não possui páginas.');
    documentPdf = loaded;
    fileDetail.textContent = `${loaded.numPages} ${loaded.numPages === 1 ? 'página' : 'páginas'}`;
    updateControls();
    await renderPage();
  } catch (error) {
    if (version !== loadVersion) return;
    fileDetail.textContent = 'Não foi possível abrir o documento';
    const message = error.name === 'PasswordException'
      ? 'PDFs protegidos por senha ainda não são suportados.'
      : `Não foi possível abrir o PDF: ${error.message}`;
    setNotice(message, true);
  }
}

async function chooseFile() {
  try {
    const file = await window.domus.selectViewerFile();
    if (file) await openFile(file);
  } catch (error) {
    setNotice(`Não foi possível selecionar o arquivo: ${error.message}`, true);
  }
}

document.querySelector('#open-pdf').addEventListener('click', chooseFile);
document.querySelector('#open-pdf-empty').addEventListener('click', chooseFile);
window.addEventListener('open-pdf-viewer', (event) => openFile(event.detail));
window.domus.onLaunchPdf((result) => {
  if (result.file) openFile(result.file);
  else {
    showScreen('viewer');
    setNotice(result.error, true);
  }
});
previous.addEventListener('click', () => {
  if (currentPage > 1) { currentPage -= 1; updateControls(); renderPage(); }
});
next.addEventListener('click', () => {
  if (documentPdf && currentPage < documentPdf.numPages) { currentPage += 1; updateControls(); renderPage(); }
});
zoomOut.addEventListener('click', () => {
  if (documentPdf && zoom > 0.5) { zoom = Math.max(0.5, Math.round((zoom - 0.25) * 100) / 100); updateControls(); renderPage(); }
});
zoomIn.addEventListener('click', () => {
  if (documentPdf && zoom < 2.5) { zoom = Math.min(2.5, Math.round((zoom + 0.25) * 100) / 100); updateControls(); renderPage(); }
});
