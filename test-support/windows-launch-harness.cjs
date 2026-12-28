const { app } = require('electron');

const timeout = setTimeout(() => {
  console.error('Tempo esgotado aguardando abertura pelo Windows.');
  app.exit(1);
}, 30000);

app.on('browser-window-created', (_event, window) => {
  window.hide();
  window.webContents.once('did-finish-load', async () => {
    try {
      const state = await window.webContents.executeJavaScript(`(async () => {
        const end = Date.now() + 15000;
        while (Date.now() < end) {
          const canvas = document.querySelector('#pdf-canvas');
          const notice = document.querySelector('#viewer-notice');
          if (!document.querySelector('#viewer-screen').hidden &&
              ((!canvas.hidden && document.querySelector('#page-indicator').textContent !== '0 / 0') ||
                (!notice.hidden && notice.classList.contains('error')))) {
            return { filename: document.querySelector('#viewer-filename').textContent,
              page: document.querySelector('#page-indicator').textContent, error: notice.classList.contains('error') ? notice.textContent : '' };
          }
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw new Error('Arquivo não foi recebido no visualizador.');
      })()`);
      console.log(`RESULT:${JSON.stringify(state)}`);
      clearTimeout(timeout);
      app.exit(0);
    } catch (error) {
      console.error(error);
      clearTimeout(timeout);
      app.exit(1);
    }
  });
});

require('../src/main');
