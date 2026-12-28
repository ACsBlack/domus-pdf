const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const [exe, input, profile] = process.argv.slice(2);
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(exe, [`--user-data-dir=${profile}`, '--remote-debugging-port=0', input], { env, stdio: 'ignore' });
let socket;
let nextId = 0;
const pending = new Map();
let exited = false;
child.on('exit', () => { exited = true; });

async function waitForPort() {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (exited) throw new Error('O aplicativo empacotado foi encerrado antes de abrir.');
    try { return Number((await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('O aplicativo empacotado não disponibilizou a interface de teste.');
}

function command(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function run() {
  const port = await waitForPort();
  let page;
  const end = Date.now() + 15000;
  while (!page && Date.now() < end) {
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    page = targets.find((target) => target.type === 'page' && target.url.includes('/src/index.html'));
    if (!page) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!page) throw new Error('A janela empacotada não foi criada.');
  socket = new WebSocket(page.webSocketDebuggerUrl);
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const promise = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) promise.reject(new Error(message.error.message));
    else promise.resolve(message.result);
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let ready = false;
  const readyDeadline = Date.now() + 15000;
  while (!ready && Date.now() < readyDeadline) {
    try {
      const state = await command('Runtime.evaluate', {
        expression: '({url: location.href, state: document.readyState})',
        returnByValue: true
      });
      ready = state.result.value.url.includes('/src/index.html') && state.result.value.state === 'complete';
    } catch (error) {
      if (!/context was destroyed/i.test(error.message)) throw error;
    }
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error('A interface do aplicativo não terminou de carregar.');
  const evaluated = await command('Runtime.evaluate', {
    awaitPromise: true, returnByValue: true,
    expression: `(async () => {
      const end = Date.now() + 15000;
      while (Date.now() < end) {
        const canvas = document.querySelector('#pdf-canvas');
        if (canvas && !canvas.hidden && document.querySelector('#page-indicator').textContent === '1 / 1') {
          const image = document.createElement('canvas');
          image.width = 600; image.height = 200;
          const context = image.getContext('2d');
          context.fillStyle = 'white'; context.fillRect(0, 0, image.width, image.height);
          context.fillStyle = 'black'; context.font = '40px Arial'; context.fillText('Nome:', 30, 80);
          const blob = await new Promise(resolve => image.toBlob(resolve, 'image/png'));
          const lines = await window.domus.recognizeFormPage(new Uint8Array(await blob.arrayBuffer()));
          return { name: document.querySelector('#viewer-filename').textContent, ocr: lines.map(line => line.text).join(' ') };
        }
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      throw new Error('O PDF não abriu no executável.');
    })()`
  });
  if (evaluated.exceptionDetails) throw new Error(evaluated.exceptionDetails.exception?.description || 'Falha ao testar o executável.');
  console.log(`RESULT:${JSON.stringify(evaluated.result.value)}`);
  await Promise.race([
    command('Browser.close').catch(() => {}),
    new Promise((resolve) => child.once('exit', resolve)),
    new Promise((resolve) => setTimeout(resolve, 3000))
  ]);
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  if (socket) socket.close();
  if (!exited) {
    try { execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Stop-Process -Id ${child.pid} -ErrorAction SilentlyContinue`]); }
    catch (error) { console.error(`Não foi possível encerrar o processo de teste: ${error.message}`); process.exitCode = 1; }
  }
});
