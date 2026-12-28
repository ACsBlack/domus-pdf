const selectButton = document.querySelector('#select-files');
const dropzone = document.querySelector('#dropzone');
const list = document.querySelector('#file-list');
const listContainer = document.querySelector('#list-container');
const count = document.querySelector('#file-count');
const clearButton = document.querySelector('#clear-files');
const mergeButton = document.querySelector('#merge');
const notice = document.querySelector('#notice');
const mergeScreen = document.querySelector('#merge-screen');
let files = [];
let busy = false;

function showNotice(message, isError = false, output = null) {
  notice.replaceChildren(document.createTextNode(message));
  notice.classList.toggle('error', isError);
  notice.hidden = false;
  if (output) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Mostrar na pasta';
    button.addEventListener('click', async () => {
      try {
        await window.domus.showInFolder(output);
      } catch (error) {
        showNotice(`Não foi possível abrir a pasta: ${error.message}`, true);
      }
    });
    notice.append(button);
    const viewButton = document.createElement('button');
    viewButton.type = 'button';
    viewButton.textContent = 'Visualizar PDF';
    viewButton.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('open-pdf-viewer', { detail: { path: output, name: output.split(/[\\/]/).pop() } }));
    });
    notice.append(viewButton);
  }
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function actionButton(label, symbol, disabled, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'icon-button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.textContent = symbol;
  button.disabled = disabled || busy;
  button.addEventListener('click', action);
  return button;
}

function render() {
  count.textContent = `${files.length} ${files.length === 1 ? 'arquivo' : 'arquivos'}`;
  listContainer.hidden = files.length === 0;
  selectButton.disabled = busy;
  clearButton.disabled = busy;
  mergeButton.disabled = busy || files.length < 2;
  list.replaceChildren();
  files.forEach((file, index) => {
    const row = document.createElement('li');
    row.className = 'file-row';
    const number = document.createElement('span');
    number.className = 'file-number';
    number.textContent = String(index + 1).padStart(2, '0');
    const icon = document.createElement('span');
    icon.className = 'pdf-icon';
    icon.textContent = 'PDF';
    const info = document.createElement('div');
    info.className = 'file-info';
    const name = document.createElement('span');
    name.className = 'file-name';
    name.textContent = file.name;
    name.title = file.name;
    const size = document.createElement('span');
    size.className = 'file-size';
    size.textContent = formatSize(file.size);
    info.append(name, size);
    const actions = document.createElement('div');
    actions.className = 'row-actions';
    const move = (offset) => {
      const target = index + offset;
      [files[index], files[target]] = [files[target], files[index]];
      render();
      const movedRow = list.children[target];
      const buttons = movedRow.querySelectorAll('button');
      const preferred = buttons[offset < 0 ? 1 : 2];
      (preferred.disabled ? buttons[offset < 0 ? 2 : 1] : preferred).focus();
    };
    actions.append(
      actionButton(`Visualizar ${file.name}`, '▤', false, () => {
        window.dispatchEvent(new CustomEvent('open-pdf-viewer', { detail: file }));
      }),
      actionButton(`Mover ${file.name} para cima`, '↑', index === 0, () => move(-1)),
      actionButton(`Mover ${file.name} para baixo`, '↓', index === files.length - 1, () => move(1)),
      actionButton(`Remover ${file.name}`, '×', false, () => { files.splice(index, 1); render(); })
    );
    row.append(number, icon, info, actions);
    list.append(row);
  });
}

function addFiles(result) {
  files.push(...result.files);
  if (result.rejected.length) {
    showNotice(`Não foi possível adicionar: ${result.rejected.join(', ')}. Selecione arquivos PDF acessíveis.`, true);
  } else if (result.files.length) {
    notice.hidden = true;
  }
  render();
}

selectButton.addEventListener('click', async () => {
  try {
    addFiles(await window.domus.selectFiles());
  } catch (error) {
    showNotice(`Não foi possível selecionar arquivos: ${error.message}`, true);
  }
});

for (const eventName of ['dragenter', 'dragover']) {
  document.addEventListener(eventName, (event) => {
    event.preventDefault();
    if (!busy && !mergeScreen.hidden) dropzone.classList.add('drag-over');
  });
}
document.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) dropzone.classList.remove('drag-over');
});
document.addEventListener('drop', async (event) => {
  event.preventDefault();
  dropzone.classList.remove('drag-over');
  if (busy || mergeScreen.hidden) return;
  try {
    addFiles(await window.domus.describeDroppedFiles(event.dataTransfer.files));
  } catch (error) {
    showNotice(`Não foi possível adicionar arquivos: ${error.message}`, true);
  }
});

clearButton.addEventListener('click', () => {
  files = [];
  notice.hidden = true;
  render();
});

window.domus.onProgress(({ current, total }) => {
  mergeButton.textContent = `Unindo ${current} de ${total}...`;
});

mergeButton.addEventListener('click', async () => {
  busy = true;
  notice.hidden = true;
  mergeButton.textContent = 'Preparando...';
  render();
  try {
    const result = await window.domus.mergeFiles(files.map((file) => file.path));
    if (!result.canceled) showNotice('Pronto! Seus arquivos foram unidos com sucesso.', false, result.output);
  } catch (error) {
    showNotice(`Não foi possível unir os arquivos: ${error.message}`, true);
  } finally {
    busy = false;
    mergeButton.replaceChildren(document.createTextNode('Unir arquivos '));
    const arrow = document.createElement('span');
    arrow.textContent = '→';
    mergeButton.append(arrow);
    render();
  }
});

render();
