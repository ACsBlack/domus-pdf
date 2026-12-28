import { loadPdf } from './pdf-reader.js';

const openButton = document.querySelector('#editor-open');
const openEmptyButton = document.querySelector('#editor-open-empty');
const undoButton = document.querySelector('#editor-undo');
const saveButton = document.querySelector('#editor-save');
const fileName = document.querySelector('#editor-filename');
const detail = document.querySelector('#editor-detail');
const notice = document.querySelector('#editor-notice');
const empty = document.querySelector('#editor-empty');
const workarea = document.querySelector('#editor-workarea');
const canvas = document.querySelector('#editor-canvas');
const pageElement = document.querySelector('#editor-page');
const overlay = document.querySelector('#editor-overlay');
const stage = document.querySelector('#editor-stage');
const previous = document.querySelector('#editor-previous');
const next = document.querySelector('#editor-next');
const zoomOut = document.querySelector('#editor-zoom-out');
const zoomIn = document.querySelector('#editor-zoom-in');
const pageIndicator = document.querySelector('#editor-page-indicator');
const zoomIndicator = document.querySelector('#editor-zoom-indicator');
const textInput = document.querySelector('#editor-text');
const fontSizeInput = document.querySelector('#editor-font-size');
const imageInput = document.querySelector('#editor-image');
const imageWidthInput = document.querySelector('#editor-image-width');
const noteInput = document.querySelector('#editor-note');
const instruction = document.querySelector('#editor-instruction');
const tools = [...document.querySelectorAll('.editor-tool')];
const options = Object.fromEntries(['text', 'image', 'note', 'highlight'].map((name) =>
  [name, document.querySelector(`#editor-${name}-options`)]));
const instructions = {
  text: 'Digite o texto e clique na página para adicioná-lo.',
  image: 'Escolha uma imagem e clique na página para posicioná-la.',
  note: 'Digite o comentário e clique na página para adicionar a anotação.',
  highlight: 'Arraste sobre a área que deseja destacar.'
};
let source = null;
let sourceBytes = null;
let documentPdf = null;
let loadingTask = null;
let currentPage = 1;
let zoom = 1;
let viewport = null;
let rendering = false;
let renderTask = null;
let renderVersion = 0;
let busy = false;
let tool = 'text';
let edits = [];
let savedEdits = [];
let selectedImage = null;
let imageVersion = 0;
let drag = null;
const imageUrls = new Set();

function isDirty() {
  return edits.length > 0 && (edits.length !== savedEdits.length || edits.some((edit, index) => edit !== savedEdits[index]));
}

function setNotice(message, isError = false, output = null) {
  notice.replaceChildren(document.createTextNode(message));
  notice.classList.toggle('error', isError);
  notice.classList.toggle('editor-notice-buttons', Boolean(output));
  notice.hidden = !message;
  if (!output) return;
  const view = document.createElement('button');
  view.type = 'button';
  view.textContent = 'Visualizar PDF';
  view.addEventListener('click', () => {
    window.dispatchEvent(new CustomEvent('open-pdf-viewer', {
      detail: { path: output, name: output.split(/[\\/]/).pop() }
    }));
  });
  const folder = document.createElement('button');
  folder.type = 'button';
  folder.textContent = 'Mostrar na pasta';
  folder.addEventListener('click', async () => {
    try { await window.domus.showInFolder(output); }
    catch (error) { setNotice(`Não foi possível abrir a pasta: ${error.message}`, true); }
  });
  notice.append(view, folder);
}

function updateControls() {
  const ready = Boolean(documentPdf) && !busy && !rendering;
  openButton.disabled = busy || rendering;
  openEmptyButton.disabled = busy || rendering;
  previous.disabled = !ready || currentPage <= 1;
  next.disabled = !ready || currentPage >= documentPdf.numPages;
  zoomOut.disabled = !ready || zoom <= 0.5;
  zoomIn.disabled = !ready || zoom >= 2.5;
  undoButton.disabled = !ready || !edits.length;
  saveButton.disabled = !ready || !edits.length;
  for (const button of tools) button.disabled = !ready;
  for (const input of [textInput, fontSizeInput, imageInput, imageWidthInput, noteInput]) input.disabled = !ready;
  pageIndicator.textContent = documentPdf ? `${currentPage} / ${documentPdf.numPages}` : '0 / 0';
  zoomIndicator.textContent = `${Math.round(zoom * 100)}%`;
  if (source) {
    detail.textContent = `${documentPdf ? documentPdf.numPages : 0} ${documentPdf && documentPdf.numPages === 1 ? 'página' : 'páginas'}${isDirty() ? ' · alterações não salvas' : ''}`;
  }
}

function drawOverlays() {
  overlay.replaceChildren();
  for (const edit of edits) {
    if (edit.page !== currentPage - 1) continue;
    const mark = document.createElement(edit.type === 'image' ? 'img' : 'div');
    mark.className = `editor-mark ${edit.type}`;
    mark.style.left = `${edit.display.x * zoom}px`;
    mark.style.top = `${edit.display.y * zoom}px`;
    if (edit.type === 'text') {
      mark.style.fontSize = `${edit.size * zoom}px`;
      mark.textContent = edit.text;
    } else {
      mark.style.width = `${edit.display.width * zoom}px`;
      mark.style.height = `${edit.display.height * zoom}px`;
      if (edit.type === 'image') {
        mark.src = edit.url;
        mark.alt = '';
      } else if (edit.type === 'note') {
        mark.textContent = '✎';
        mark.title = edit.text;
        mark.setAttribute('aria-label', `Anotação: ${edit.text}`);
      }
    }
    overlay.append(mark);
  }
}

async function renderPage() {
  const version = ++renderVersion;
  const oldTask = renderTask;
  if (oldTask) oldTask.cancel();
  rendering = true;
  pageElement.hidden = true;
  updateControls();
  try {
    if (oldTask) {
      try { await oldTask.promise; }
      catch (error) { if (error.name !== 'RenderingCancelledException') throw error; }
    }
    if (version !== renderVersion || !documentPdf) return;
    const page = await documentPdf.getPage(currentPage);
    if (version !== renderVersion) return;
    viewport = page.getViewport({ scale: 1 });
    const scaled = page.getViewport({ scale: zoom });
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (scaled.width * ratio > 16384 || scaled.height * ratio > 16384 ||
        scaled.width * scaled.height * ratio * ratio > 64000000) {
      throw new Error('Esta página é grande demais para o zoom selecionado.');
    }
    canvas.width = Math.floor(scaled.width * ratio);
    canvas.height = Math.floor(scaled.height * ratio);
    canvas.style.width = `${scaled.width}px`;
    canvas.style.height = `${scaled.height}px`;
    pageElement.style.width = `${scaled.width}px`;
    pageElement.style.height = `${scaled.height}px`;
    renderTask = page.render({
      canvas,
      canvasContext: canvas.getContext('2d'),
      viewport: scaled,
      transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0]
    });
    await renderTask.promise;
    if (version !== renderVersion) return;
    drawOverlays();
    pageElement.hidden = false;
    stage.scrollTop = 0;
    setNotice('');
  } catch (error) {
    if (version === renderVersion && error.name !== 'RenderingCancelledException') {
      viewport = null;
      setNotice(`Não foi possível mostrar a página: ${error.message}`, true);
    }
  } finally {
    if (version === renderVersion) {
      rendering = false;
      updateControls();
    }
  }
}

function clearImages() {
  for (const url of imageUrls) URL.revokeObjectURL(url);
  imageUrls.clear();
  selectedImage = null;
  imageInput.value = '';
  imageVersion += 1;
}

async function chooseFile() {
  if (busy || rendering) return;
  busy = true;
  updateControls();
  let nextTask = null;
  try {
    const file = await window.domus.selectViewerFile();
    if (!file) return;
    if (isDirty() && !await window.domus.confirmDiscardChanges()) return;
    setNotice('Abrindo PDF...');
    const bytes = new Uint8Array(await window.domus.readViewerFile(file.path));
    nextTask = loadPdf(bytes.slice());
    const nextDocument = await nextTask.promise;
    if (!nextDocument.numPages) throw new Error('O documento não possui páginas.');
    const previousTask = loadingTask;
    if (renderTask) renderTask.cancel();
    renderTask = null;
    clearImages();
    source = file;
    sourceBytes = bytes;
    documentPdf = nextDocument;
    loadingTask = nextTask;
    nextTask = null;
    currentPage = 1;
    zoom = 1;
    edits = [];
    savedEdits = [];
    fileName.textContent = file.name;
    empty.hidden = true;
    workarea.hidden = false;
    await renderPage();
    if (previousTask) {
      try { await previousTask.destroy(); }
      catch (error) { console.error('Não foi possível liberar o PDF anterior:', error); }
    }
  } catch (error) {
    const message = error.name === 'PasswordException'
      ? 'PDFs protegidos por senha ainda não são suportados.'
      : `Não foi possível abrir o PDF: ${error.message}`;
    setNotice(message, true);
  } finally {
    if (nextTask) {
      try { await nextTask.destroy(); }
      catch (error) { console.error('Não foi possível liberar o PDF:', error); }
    }
    busy = false;
    updateControls();
  }
}

function position(event) {
  const bounds = overlay.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(viewport.width, (event.clientX - bounds.left) / zoom)),
    y: Math.max(0, Math.min(viewport.height, (event.clientY - bounds.top) / zoom))
  };
}

function pdfRect(x, y, width, height) {
  const points = [
    viewport.convertToPdfPoint(x, y),
    viewport.convertToPdfPoint(x + width, y),
    viewport.convertToPdfPoint(x, y + height),
    viewport.convertToPdfPoint(x + width, y + height)
  ];
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  return { rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], quads: points.flat() };
}

function addEdit(edit) {
  edits.push(edit);
  setNotice('');
  drawOverlays();
  updateControls();
}

function addAt(point) {
  const rotation = ((viewport.rotation % 360) + 360) % 360;
  if (tool === 'text') {
    const text = textInput.value;
    const size = Number(fontSizeInput.value);
    if (!text.trim()) throw new Error('Digite o texto antes de clicar na página.');
    if (!Number.isFinite(size) || size < 6 || size > 96) throw new Error('Escolha um tamanho de texto entre 6 e 96.');
    const measure = canvas.getContext('2d');
    measure.save();
    measure.font = `${size}px Arial`;
    const width = measure.measureText(text).width;
    measure.restore();
    if (point.x + width > viewport.width || point.y + size > viewport.height) {
      throw new Error('O texto não cabe nessa posição. Escolha outro local ou reduza o tamanho.');
    }
    const [x, y] = viewport.convertToPdfPoint(point.x, point.y + size);
    addEdit({ type: 'text', page: currentPage - 1, text, size, x, y, rotation, display: point });
  } else if (tool === 'note') {
    const text = noteInput.value;
    if (!text.trim()) throw new Error('Digite o comentário antes de clicar na página.');
    const width = Math.min(24, viewport.width - point.x);
    const height = Math.min(24, viewport.height - point.y);
    if (width < 10 || height < 10) throw new Error('Escolha um local mais distante da borda.');
    const { rect } = pdfRect(point.x, point.y, width, height);
    addEdit({ type: 'note', page: currentPage - 1, text, rect, display: { ...point, width, height } });
  } else if (tool === 'image') {
    if (!selectedImage) throw new Error('Escolha uma imagem PNG ou JPEG antes de clicar na página.');
    const width = Number(imageWidthInput.value);
    if (!Number.isFinite(width) || width < 20 || width > 1000) throw new Error('Escolha uma largura entre 20 e 1000.');
    const height = width * selectedImage.height / selectedImage.width;
    if (point.x + width > viewport.width || point.y + height > viewport.height) {
      throw new Error('A imagem não cabe nessa posição. Escolha outro local ou reduza a largura.');
    }
    const [x, y] = viewport.convertToPdfPoint(point.x, point.y + height);
    addEdit({
      type: 'image', page: currentPage - 1, bytes: selectedImage.bytes, format: selectedImage.format,
      url: selectedImage.url, x, y, width, height, rotation, display: { ...point, width, height }
    });
  }
}

function setTool(name) {
  tool = name;
  for (const button of tools) {
    const active = button.dataset.tool === name;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  for (const [key, element] of Object.entries(options)) element.hidden = key !== name;
  instruction.textContent = instructions[name];
  setNotice('');
}

imageInput.addEventListener('change', async () => {
  const version = ++imageVersion;
  selectedImage = null;
  const file = imageInput.files[0];
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const png = bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value);
    const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (!png && !jpeg) throw new Error('Escolha uma imagem PNG ou JPEG válida.');
    const format = png ? 'png' : 'jpeg';
    const blob = new Blob([bytes], { type: png ? 'image/png' : 'image/jpeg' });
    const bitmap = await createImageBitmap(blob);
    const { width, height } = bitmap;
    bitmap.close();
    if (version !== imageVersion) return;
    const url = URL.createObjectURL(blob);
    imageUrls.add(url);
    selectedImage = { bytes, width, height, format, url };
    setNotice('');
  } catch (error) {
    if (version === imageVersion) setNotice(`Não foi possível carregar a imagem: ${error.message}`, true);
  }
});

overlay.addEventListener('pointerdown', (event) => {
  if (busy || rendering || !viewport || event.button !== 0) return;
  if (event.target.closest('.editor-mark.note')) return;
  const point = position(event);
  if (tool === 'highlight') {
    drag = { start: point, pointerId: event.pointerId };
    const selection = document.createElement('div');
    selection.className = 'editor-selection';
    overlay.append(selection);
    drag.selection = selection;
    overlay.setPointerCapture(event.pointerId);
  } else {
    try { addAt(point); }
    catch (error) { setNotice(error.message, true); }
  }
});
overlay.addEventListener('pointermove', (event) => {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const end = position(event);
  const x = Math.min(drag.start.x, end.x);
  const y = Math.min(drag.start.y, end.y);
  drag.selection.style.left = `${x * zoom}px`;
  drag.selection.style.top = `${y * zoom}px`;
  drag.selection.style.width = `${Math.abs(end.x - drag.start.x) * zoom}px`;
  drag.selection.style.height = `${Math.abs(end.y - drag.start.y) * zoom}px`;
});
overlay.addEventListener('pointerup', (event) => {
  if (!drag || drag.pointerId !== event.pointerId) return;
  const end = position(event);
  const x = Math.min(drag.start.x, end.x);
  const y = Math.min(drag.start.y, end.y);
  const width = Math.abs(end.x - drag.start.x);
  const height = Math.abs(end.y - drag.start.y);
  drag.selection.remove();
  drag = null;
  if (width < 3 || height < 3) {
    setNotice('Arraste sobre a área de texto para criar o destaque.', true);
    return;
  }
  addEdit({ type: 'highlight', page: currentPage - 1, ...pdfRect(x, y, width, height), display: { x, y, width, height } });
});
overlay.addEventListener('pointercancel', () => {
  if (drag) drag.selection.remove();
  drag = null;
});

for (const button of tools) button.addEventListener('click', () => setTool(button.dataset.tool));
openButton.addEventListener('click', chooseFile);
openEmptyButton.addEventListener('click', chooseFile);
previous.addEventListener('click', () => { if (!previous.disabled) { currentPage -= 1; renderPage(); } });
next.addEventListener('click', () => { if (!next.disabled) { currentPage += 1; renderPage(); } });
zoomOut.addEventListener('click', () => { if (!zoomOut.disabled) { zoom = Math.max(0.5, zoom - 0.25); renderPage(); } });
zoomIn.addEventListener('click', () => { if (!zoomIn.disabled) { zoom = Math.min(2.5, zoom + 0.25); renderPage(); } });
undoButton.addEventListener('click', () => {
  if (busy || rendering || !edits.length) return;
  edits.pop();
  setNotice('');
  drawOverlays();
  updateControls();
});
saveButton.addEventListener('click', async () => {
  if (busy || rendering || !source || !edits.length) return;
  busy = true;
  updateControls();
  setNotice('Salvando PDF...');
  try {
    const result = await window.domus.saveEditedPdf(source.path, sourceBytes, edits);
    if (result.canceled) setNotice('');
    else {
      savedEdits = edits.slice();
      setNotice('PDF editado salvo com sucesso.', false, result.output);
    }
  } catch (error) {
    setNotice(`Não foi possível salvar o PDF: ${error.message}`, true);
  } finally {
    busy = false;
    updateControls();
  }
});
window.addEventListener('beforeunload', (event) => {
  if (isDirty() || busy) event.returnValue = false;
});
