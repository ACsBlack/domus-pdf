import { loadPdf } from './pdf-reader.js';
import { suggestFields } from './form-suggestions.mjs';

const $ = (id) => document.querySelector(`#form-${id}`);
const canvas = $('canvas');
const overlay = $('overlay');
const labels = { text: 'Texto', checkbox: 'Caixa', radio: 'Opção', dropdown: 'Lista', signature: 'Assinatura' };
const inputs = ['name', 'value', 'options', 'x', 'y', 'width', 'height'];
let source = null;
let sourceBytes = null;
let loadingTask = null;
let pdf = null;
let page = 1;
let zoom = 1;
let viewport = null;
let renderTask = null;
let rendering = false;
let busy = false;
let fields = [];
let selected = null;
let nextId = 1;
let savedState = '[]';
let drag = null;
let propertiesPending = false;

function dirty() {
  return propertiesPending || JSON.stringify(fields) !== savedState;
}

function notice(message, error = false, output = null) {
  const element = $('notice');
  element.replaceChildren(document.createTextNode(message));
  element.hidden = !message;
  element.classList.toggle('error', error);
  if (output) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'text-button';
    button.textContent = 'Mostrar na pasta';
    button.addEventListener('click', async () => {
      try { await window.domus.showInFolder(output); }
      catch (err) { notice(`Não foi possível abrir a pasta: ${err.message}`, true); }
    });
    element.append(' ', button);
  }
}

function updateControls() {
  const ready = Boolean(pdf) && !busy && !rendering;
  $('open').disabled = busy || rendering;
  $('open-empty').disabled = busy || rendering;
  $('type').disabled = !ready;
  $('detect').disabled = !ready || !viewport;
  $('previous').disabled = !ready || page <= 1;
  $('next').disabled = !ready || page >= pdf.numPages;
  $('zoom-out').disabled = !ready || zoom <= 0.5;
  $('zoom-in').disabled = !ready || zoom >= 2.5;
  $('save').disabled = !ready || !fields.length;
  $('page-indicator').textContent = pdf ? `${page} / ${pdf.numPages}` : '0 / 0';
  $('zoom-indicator').textContent = `${Math.round(zoom * 100)}%`;
  if (source) $('detail').textContent = `${pdf.numPages} ${pdf.numPages === 1 ? 'página' : 'páginas'}${dirty() ? ' · alterações não salvas' : ''}`;
  for (const id of [...inputs, 'apply', 'revert', 'accept', 'remove']) $(id).disabled = !ready;
}

function drawFields() {
  overlay.replaceChildren();
  $('list').replaceChildren();
  for (const field of fields.filter((item) => item.page === page - 1)) {
    const mark = document.createElement('button');
    mark.type = 'button';
    mark.className = `form-mark${selected === field.id ? ' selected' : ''}${field.suggested ? ' suggested' : ''}`;
    mark.style.left = `${field.display.x * zoom}px`;
    mark.style.top = `${field.display.y * zoom}px`;
    mark.style.width = `${field.display.width * zoom}px`;
    mark.style.height = `${field.display.height * zoom}px`;
    mark.textContent = field.name;
    mark.title = `${labels[field.type]}: ${field.name}`;
    mark.addEventListener('pointerdown', (event) => event.stopPropagation());
    mark.addEventListener('click', () => selectField(field.id));
    overlay.append(mark);
    const item = document.createElement('button');
    item.type = 'button';
    item.classList.toggle('active', selected === field.id);
    item.textContent = `${field.suggested ? '⚠ ' : ''}${labels[field.type]} · ${field.name}`;
    item.addEventListener('click', () => selectField(field.id));
    $('list').append(item);
  }
  if (!$('list').childElementCount) $('list').textContent = 'Nenhum campo nesta página.';
  updateControls();
}

function selectField(id) {
  if (propertiesPending) {
    notice('Aplique as propriedades antes de selecionar outro campo.', true);
    return false;
  }
  selected = id;
  const field = fields.find((item) => item.id === id);
  $('properties').hidden = !field;
  if (field) {
    $('name').value = field.name;
    $('value').value = field.value || '';
    $('options').value = (field.options || []).join('\n');
    $('value-row').hidden = field.type !== 'radio';
    $('options-row').hidden = field.type !== 'dropdown';
    $('accept').hidden = !field.suggested;
    for (const key of ['x', 'y', 'width', 'height']) $(key).value = Math.round(field.display[key] * 10) / 10;
  }
  drawFields();
  return true;
}

async function renderPage() {
  rendering = true;
  viewport = null;
  $('page').hidden = true;
  updateControls();
  try {
    const pdfPage = await pdf.getPage(page);
    const base = pdfPage.getViewport({ scale: 1 });
    const scaled = pdfPage.getViewport({ scale: zoom });
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (scaled.width * ratio > 16384 || scaled.height * ratio > 16384 ||
        scaled.width * scaled.height * ratio * ratio > 64000000) {
      throw new Error('Esta página é grande demais para o zoom selecionado.');
    }
    canvas.width = Math.floor(scaled.width * ratio);
    canvas.height = Math.floor(scaled.height * ratio);
    canvas.style.width = `${scaled.width}px`;
    canvas.style.height = `${scaled.height}px`;
    $('page').style.width = `${scaled.width}px`;
    $('page').style.height = `${scaled.height}px`;
    renderTask = pdfPage.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: scaled,
      transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0] });
    await renderTask.promise;
    viewport = base;
    $('page').hidden = false;
    $('stage').scrollTop = 0;
    drawFields();
    notice('');
  } catch (error) {
    notice(`Não foi possível mostrar a página: ${error.message}`, true);
  } finally {
    renderTask = null;
    rendering = false;
    updateControls();
  }
}

async function openFile() {
  if (busy || rendering) return;
  busy = true;
  updateControls();
  let task;
  try {
    const file = await window.domus.selectViewerFile();
    if (!file || (dirty() && !await window.domus.confirmDiscardChanges())) return;
    notice('Abrindo PDF...');
    const bytes = new Uint8Array(await window.domus.readViewerFile(file.path));
    task = loadPdf(bytes.slice());
    const document = await task.promise;
    if (!document.numPages) throw new Error('O documento não possui páginas.');
    const oldTask = loadingTask;
    loadingTask = task;
    task = null;
    pdf = document;
    source = file;
    sourceBytes = bytes;
    fields = [];
    savedState = '[]';
    propertiesPending = false;
    selected = null;
    page = 1;
    zoom = 1;
    $('filename').textContent = file.name;
    $('empty').hidden = true;
    $('workarea').hidden = false;
    selectField(null);
    await renderPage();
    if (oldTask) await oldTask.destroy();
  } catch (error) {
    notice(error.name === 'PasswordException' ? 'PDFs protegidos por senha não são suportados.' : `Não foi possível abrir o PDF: ${error.message}`, true);
  } finally {
    if (task) await task.destroy();
    busy = false;
    updateControls();
  }
}

function toRect(display) {
  const points = [
    viewport.convertToPdfPoint(display.x, display.y),
    viewport.convertToPdfPoint(display.x + display.width, display.y),
    viewport.convertToPdfPoint(display.x, display.y + display.height),
    viewport.convertToPdfPoint(display.x + display.width, display.y + display.height)
  ];
  return [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])),
    Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
}

function newField(type, display, suggested = false, name = '') {
  const id = nextId++;
  return {
    id, page: page - 1, type, name: name || `Campo ${id}`, display, rect: toRect(display),
    rotation: ((viewport.rotation % 360) + 360) % 360, suggested,
    ...(type === 'radio' ? { value: `Opção ${id}` } : {}),
    ...(type === 'dropdown' ? { options: ['Opção 1', 'Opção 2'] } : {})
  };
}

function position(event) {
  const bounds = overlay.getBoundingClientRect();
  return { x: Math.max(0, Math.min(viewport.width, (event.clientX - bounds.left) / zoom)),
    y: Math.max(0, Math.min(viewport.height, (event.clientY - bounds.top) / zoom)) };
}

overlay.addEventListener('pointerdown', (event) => {
  if (busy || rendering || !viewport || event.button !== 0 || event.target !== overlay) return;
  if (propertiesPending) { notice('Aplique as propriedades antes de criar outro campo.', true); return; }
  const selection = document.createElement('div');
  selection.className = 'form-selection';
  overlay.append(selection);
  drag = { start: position(event), id: event.pointerId, selection };
  overlay.setPointerCapture(event.pointerId);
});
overlay.addEventListener('pointermove', (event) => {
  if (!drag || drag.id !== event.pointerId) return;
  const end = position(event);
  Object.assign(drag.selection.style, {
    left: `${Math.min(drag.start.x, end.x) * zoom}px`, top: `${Math.min(drag.start.y, end.y) * zoom}px`,
    width: `${Math.abs(drag.start.x - end.x) * zoom}px`, height: `${Math.abs(drag.start.y - end.y) * zoom}px`
  });
});
overlay.addEventListener('pointerup', (event) => {
  if (!drag || drag.id !== event.pointerId) return;
  const end = position(event);
  const display = { x: Math.min(drag.start.x, end.x), y: Math.min(drag.start.y, end.y),
    width: Math.abs(drag.start.x - end.x), height: Math.abs(drag.start.y - end.y) };
  drag.selection.remove();
  drag = null;
  if (display.width < 5 || display.height < 5) return notice('Arraste uma área maior para criar o campo.', true);
  const field = newField($('type').value, display);
  fields.push(field);
  notice('');
  selectField(field.id);
});
overlay.addEventListener('pointercancel', () => { if (drag) drag.selection.remove(); drag = null; });

$('apply').addEventListener('click', () => {
  const field = fields.find((item) => item.id === selected);
  if (!field || !viewport) return;
  const display = Object.fromEntries(['x', 'y', 'width', 'height'].map((key) => [key, Number($(key).value)]));
  const name = $('name').value.trim();
  const options = $('options').value.split('\n').map((item) => item.trim()).filter(Boolean);
  const value = $('value').value.trim();
  if (!name || name.includes('.')) return notice('Informe um nome sem pontos para o campo.', true);
  if (Object.values(display).some((n) => !Number.isFinite(n)) || display.x < 0 || display.y < 0 ||
      display.width < 5 || display.height < 5 || display.x + display.width > viewport.width ||
      display.y + display.height > viewport.height) return notice('A posição ou o tamanho está fora da página.', true);
  if (field.type === 'dropdown' && (options.length < 2 || new Set(options).size !== options.length)) {
    return notice('Informe pelo menos duas opções diferentes para a lista.', true);
  }
  if (field.type === 'radio' && !value) return notice('Informe o valor desta opção.', true);
  Object.assign(field, { name, display, rect: toRect(display) });
  if (field.type === 'dropdown') field.options = options;
  if (field.type === 'radio') field.value = value;
  propertiesPending = false;
  notice('');
  selectField(field.id);
});
$('accept').addEventListener('click', () => {
  if (propertiesPending) return notice('Aplique as propriedades antes de aceitar a sugestão.', true);
  const field = fields.find((item) => item.id === selected);
  if (field) { field.suggested = false; selectField(field.id); }
});
$('revert').addEventListener('click', () => {
  propertiesPending = false;
  selectField(selected);
  notice('');
});
$('remove').addEventListener('click', () => {
  fields = fields.filter((field) => field.id !== selected);
  propertiesPending = false;
  selectField(null);
});
for (const id of inputs) $(id).addEventListener('input', () => { propertiesPending = true; updateControls(); });
$('open').addEventListener('click', openFile);
$('open-empty').addEventListener('click', openFile);
$('previous').addEventListener('click', () => { if (!$('previous').disabled && selectField(null)) { page--; renderPage(); } });
$('next').addEventListener('click', () => { if (!$('next').disabled && selectField(null)) { page++; renderPage(); } });
$('zoom-out').addEventListener('click', () => { if (!$('zoom-out').disabled) { zoom = Math.max(0.5, zoom - 0.25); renderPage(); } });
$('zoom-in').addEventListener('click', () => { if (!$('zoom-in').disabled) { zoom = Math.min(2.5, zoom + 0.25); renderPage(); } });
$('gov').addEventListener('click', async () => {
  try { await window.domus.openGovSigner(); }
  catch (error) { notice(`Não foi possível abrir o portal gov.br: ${error.message}`, true); }
});
$('save').addEventListener('click', async () => {
  if (busy || rendering || !source || !fields.length) return;
  if (propertiesPending) return notice('Aplique as propriedades antes de salvar.', true);
  if (fields.some((field) => field.suggested)) return notice('Aceite ou remova todas as sugestões antes de salvar.', true);
  busy = true;
  updateControls();
  notice('Salvando formulário...');
  try {
    const result = await window.domus.savePreparedForm(source.path, sourceBytes, fields);
    if (result.canceled) notice('');
    else { savedState = JSON.stringify(fields); notice('Formulário salvo com sucesso.', false, result.output); }
  } catch (error) {
    notice(`Não foi possível salvar o formulário: ${error.message}`, true);
  } finally {
    busy = false;
    updateControls();
  }
});
$('detect').addEventListener('click', async () => {
  if (busy || rendering || !viewport) return;
  busy = true;
  updateControls();
  notice('Reconhecendo a página no seu computador...');
  try {
    const pdfPage = await pdf.getPage(page);
    const scale = 2;
    const view = pdfPage.getViewport({ scale });
    if (view.width * view.height > 32000000 || view.width > 16384 || view.height > 16384) {
      throw new Error('A página é grande demais para reconhecimento.');
    }
    const image = document.createElement('canvas');
    image.width = Math.ceil(view.width);
    image.height = Math.ceil(view.height);
    await pdfPage.render({ canvas: image, canvasContext: image.getContext('2d'), viewport: view }).promise;
    const blob = await new Promise((resolve, reject) => image.toBlob((value) => value ? resolve(value) : reject(new Error('Não foi possível gerar a imagem.')), 'image/png'));
    const lines = await window.domus.recognizeFormPage(new Uint8Array(await blob.arrayBuffer()));
    let count = 0;
    for (const suggestion of suggestFields(lines, viewport, scale)) {
      const { x, y } = suggestion.display;
      if (fields.some((item) => item.page === page - 1 && Math.abs(item.display.x - x) < 10 && Math.abs(item.display.y - y) < 10)) continue;
      fields.push(newField(suggestion.type, suggestion.display, true, suggestion.name));
      count++;
    }
    drawFields();
    notice(count ? `${count} sugestão(ões) encontrada(s). Revise e aceite ou remova cada uma.` : 'Nenhuma sugestão encontrada. Você pode criar os campos manualmente.');
  } catch (error) {
    notice(`Não foi possível detectar campos: ${error.message}`, true);
  } finally {
    busy = false;
    updateControls();
  }
});
window.addEventListener('beforeunload', (event) => { if (dirty() || busy) event.returnValue = false; });
