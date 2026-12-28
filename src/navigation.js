const tools = {
  merge: { screen: document.querySelector('#merge-screen'), button: document.querySelector('#nav-merge'), title: 'Unir PDF' },
  viewer: { screen: document.querySelector('#viewer-screen'), button: document.querySelector('#nav-viewer'), title: 'Visualizar PDF' },
  organizer: { screen: document.querySelector('#organizer-screen'), button: document.querySelector('#nav-organizer'), title: 'Organizar páginas' },
  editor: { screen: document.querySelector('#editor-screen'), button: document.querySelector('#nav-editor'), title: 'Editar PDF' },
  form: { screen: document.querySelector('#form-screen'), button: document.querySelector('#nav-form'), title: 'Preparar formulário' }
};

export function showScreen(name) {
  for (const [key, tool] of Object.entries(tools)) {
    const active = key === name;
    tool.screen.hidden = !active;
    tool.button.classList.toggle('active', active);
    if (active) tool.button.setAttribute('aria-current', 'page');
    else tool.button.removeAttribute('aria-current');
  }
  document.querySelector('#current-tool').textContent = tools[name].title;
}

for (const [name, tool] of Object.entries(tools)) {
  tool.button.addEventListener('click', () => showScreen(name));
}
