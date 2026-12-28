import { loadPdf } from './pdf-reader.js';

const list = document.querySelector('#organizer-list');
const empty = document.querySelector('#organizer-empty');
const pagesContainer = document.querySelector('#organizer-pages');
const fileName = document.querySelector('#organizer-filename');
const detail = document.querySelector('#organizer-detail');
const notice = document.querySelector('#organizer-notice');
const openButton = document.querySelector('#organizer-open');
const openEmptyButton = document.querySelector('#organizer-open-empty');
const saveButton = document.querySelector('#organizer-save');
const undoButton = document.querySelector('#organizer-undo');
let source = null;
let sourceBytes = null;
let documentPdf = null;
let loadingTask = null;
let pages = [];
let history = [];
let savedState = '';
let busy = false;
let draggedIndex = null;
const cards = new Map();
const thumbnailQueue = new Set();
let activeThumbnails = 0;

function isDirty() {
  return Boolean(source) && JSON.stringify(pages) !== savedState;
}

function setNotice(message, isError = false, output = null) {
  notice.replaceChildren(document.createTextNode(message));
  notice.classList.toggle('error', isError);
  notice.classList.toggle('organizer-save-message', Boolean(output));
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
    try {
      await window.domus.showInFolder(output);
    } catch (error) {
      setNotice(`Não foi possível abrir a pasta: ${error.message}`, true);
    }
  });
  notice.append(view, folder);
}

function updateControls() {
  openButton.disabled = busy;
  openEmptyButton.disabled = busy;
  saveButton.disabled = busy || !source || !pages.length;
  undoButton.disabled = busy || !history.length;
  if (source) {
    detail.textContent = `${pages.length} ${pages.length === 1 ? 'página' : 'páginas'}${isDirty() ? ' · alterações não salvas' : ''}`;
  }
  for (const [position, page] of pages.entries()) {
    const card = cards.get(page.index);
    if (!card) continue;
    card.position.textContent = `Página ${position + 1}`;
    card.canvas.style.transform = `rotate(${page.rotation}deg)`;
    card.left.disabled = busy || position === 0;
    card.right.disabled = busy || position === pages.length - 1;
    card.rotate.disabled = busy;
    card.remove.disabled = busy || pages.length === 1;
    card.element.draggable = !busy;
  }
}

function remember() {
  history.push(pages.map((page) => ({ ...page })));
  if (history.length > 30) history.shift();
}

function changePages(action) {
  if (busy) return;
  remember();
  action();
  setNotice('');
  renderList();
}

function movePage(index, target) {
  const position = pages.findIndex((page) => page.index === index);
  if (position < 0 || target < 0 || target >= pages.length || position === target) return;
  changePages(() => {
    const [page] = pages.splice(position, 1);
    pages.splice(target, 0, page);
  });
}

function createButton(label, symbol, handler) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.textContent = symbol;
  button.addEventListener('click', handler);
  return button;
}

function createCard(index) {
  const element = document.createElement('li');
  element.className = 'page-card';
  const preview = document.createElement('div');
  preview.className = 'page-preview';
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-label', `Miniatura da página original ${index + 1}`);
  canvas.hidden = true;
  const message = document.createElement('span');
  message.className = 'page-preview-message';
  message.textContent = 'Carregando miniatura...';
  preview.append(canvas, message);
  const label = document.createElement('div');
  label.className = 'page-card-label';
  const position = document.createElement('strong');
  const original = document.createElement('small');
  original.textContent = `Original ${index + 1}`;
  label.append(position, original);
  const actions = document.createElement('div');
  actions.className = 'page-actions';
  const left = createButton(`Mover página original ${index + 1} para antes`, '←', () => {
    movePage(index, pages.findIndex((page) => page.index === index) - 1);
    (left.disabled ? right : left).focus();
  });
  const right = createButton(`Mover página original ${index + 1} para depois`, '→', () => {
    movePage(index, pages.findIndex((page) => page.index === index) + 1);
    (right.disabled ? left : right).focus();
  });
  const rotate = createButton(`Girar página original ${index + 1}`, '↻', () => {
    changePages(() => {
      const page = pages.find((item) => item.index === index);
      page.rotation = (page.rotation + 90) % 360;
    });
    rotate.focus();
  });
  const remove = createButton(`Remover página original ${index + 1}`, '×', () => {
    if (pages.length <= 1) return;
    changePages(() => { pages = pages.filter((page) => page.index !== index); });
    undoButton.focus();
  });
  remove.classList.add('remove-page');
  actions.append(left, right, rotate, remove);
  element.append(preview, label, actions);
  element.addEventListener('dragstart', (event) => {
    if (busy) { event.preventDefault(); return; }
    draggedIndex = index;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(index));
  });
  element.addEventListener('dragover', (event) => {
    if (draggedIndex === null || draggedIndex === index) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    element.classList.add('drag-target');
  });
  element.addEventListener('dragleave', () => element.classList.remove('drag-target'));
  element.addEventListener('drop', (event) => {
    if (draggedIndex === null) return;
    event.preventDefault();
    event.stopPropagation();
    element.classList.remove('drag-target');
    movePage(draggedIndex, pages.findIndex((page) => page.index === index));
    draggedIndex = null;
  });
  element.addEventListener('dragend', () => {
    draggedIndex = null;
    for (const card of cards.values()) card.element.classList.remove('drag-target');
  });
  return { index, element, canvas, message, position, left, right, rotate, remove, visible: false, rendering: false, rendered: false, failed: false, task: null };
}

function clearThumbnail(card) {
  card.rendered = false;
  card.canvas.hidden = true;
  card.canvas.width = 0;
  card.canvas.height = 0;
  card.message.hidden = false;
}

async function renderThumbnail(card, pdf) {
  card.rendering = true;
  try {
    const page = await pdf.getPage(card.index + 1);
    if (!card.visible || pdf !== documentPdf) return;
    const size = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(150 / size.width, 150 / size.height) });
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    card.canvas.width = Math.max(1, Math.floor(viewport.width * ratio));
    card.canvas.height = Math.max(1, Math.floor(viewport.height * ratio));
    card.canvas.style.width = `${Math.floor(viewport.width)}px`;
    card.canvas.style.height = `${Math.floor(viewport.height)}px`;
    card.task = page.render({
      canvas: card.canvas,
      canvasContext: card.canvas.getContext('2d'),
      viewport,
      transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0]
    });
    await card.task.promise;
    if (!card.visible || pdf !== documentPdf) return;
    card.rendered = true;
    card.canvas.hidden = false;
    card.message.hidden = true;
  } catch (error) {
    if (error.name !== 'RenderingCancelledException' && pdf === documentPdf) {
      card.failed = true;
      card.message.textContent = 'Não foi possível carregar a miniatura.';
      console.error(`Erro na página ${card.index + 1}:`, error);
    }
  } finally {
    card.task = null;
    card.rendering = false;
    if (!card.visible || pdf !== documentPdf) clearThumbnail(card);
    if (card.visible && !card.rendered && !card.failed && pdf === documentPdf) queueThumbnail(card);
  }
}

function pumpThumbnails() {
  while (activeThumbnails < 2 && thumbnailQueue.size) {
    const card = thumbnailQueue.values().next().value;
    thumbnailQueue.delete(card);
    if (!card.visible || card.rendering || card.rendered || card.failed || !documentPdf) continue;
    activeThumbnails += 1;
    renderThumbnail(card, documentPdf).finally(() => {
      activeThumbnails -= 1;
      pumpThumbnails();
    });
  }
}

function queueThumbnail(card) {
  thumbnailQueue.add(card);
  pumpThumbnails();
}

const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const card = cards.get(Number(entry.target.dataset.index));
    if (!card || card.element !== entry.target) continue;
    card.visible = entry.isIntersecting;
    if (card.visible && !card.rendered && !card.failed) queueThumbnail(card);
    if (!card.visible) {
      thumbnailQueue.delete(card);
      if (card.task) card.task.cancel();
      if (!card.rendering) clearThumbnail(card);
    }
  }
}, { rootMargin: '250px' });

function renderList() {
  const included = new Set(pages.map((page) => page.index));
  for (const card of cards.values()) {
    if (!included.has(card.index) && card.element.isConnected) {
      observer.unobserve(card.element);
      card.visible = false;
      thumbnailQueue.delete(card);
      if (card.task) card.task.cancel();
      if (!card.rendering) clearThumbnail(card);
      card.element.remove();
    }
  }
  let nextElement = list.firstElementChild;
  for (const page of pages) {
    let card = cards.get(page.index);
    if (!card) {
      card = createCard(page.index);
      card.element.dataset.index = String(page.index);
      cards.set(page.index, card);
    }
    const wasConnected = card.element.isConnected;
    if (card.element !== nextElement) list.insertBefore(card.element, nextElement);
    nextElement = card.element.nextElementSibling;
    if (!wasConnected) observer.observe(card.element);
  }
  updateControls();
}

function clearCards() {
  thumbnailQueue.clear();
  for (const card of cards.values()) {
    observer.unobserve(card.element);
    card.visible = false;
    if (card.task) card.task.cancel();
  }
  cards.clear();
  list.replaceChildren();
}

async function chooseFile() {
  if (busy) return;
  busy = true;
  updateControls();
  let nextTask = null;
  try {
    const file = await window.domus.selectViewerFile();
    if (!file) return;
    if (isDirty() && !await window.domus.confirmDiscardOrganization()) return;
    setNotice('Abrindo PDF...');
    const bytes = new Uint8Array(await window.domus.readViewerFile(file.path));
    nextTask = loadPdf(bytes.slice());
    const nextDocument = await nextTask.promise;
    if (!nextDocument.numPages) throw new Error('O documento não possui páginas.');
    const previousTask = loadingTask;
    clearCards();
    source = file;
    sourceBytes = bytes;
    loadingTask = nextTask;
    nextTask = null;
    documentPdf = nextDocument;
    pages = Array.from({ length: nextDocument.numPages }, (_, index) => ({ index, rotation: 0 }));
    history = [];
    savedState = JSON.stringify(pages);
    fileName.textContent = file.name;
    empty.hidden = true;
    pagesContainer.hidden = false;
    setNotice('');
    renderList();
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

openButton.addEventListener('click', chooseFile);
openEmptyButton.addEventListener('click', chooseFile);
undoButton.addEventListener('click', () => {
  if (busy || !history.length) return;
  pages = history.pop();
  setNotice('');
  renderList();
});
saveButton.addEventListener('click', async () => {
  if (busy || !source || !pages.length) return;
  busy = true;
  updateControls();
  setNotice('Salvando PDF...');
  try {
    const result = await window.domus.saveOrganizedPdf(source.path, sourceBytes, pages);
    if (result.canceled) setNotice('');
    else {
      savedState = JSON.stringify(pages);
      setNotice('PDF organizado salvo com sucesso.', false, result.output);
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
