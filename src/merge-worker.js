const { parentPort, workerData } = require('node:worker_threads');
const { mergePdfs } = require('./merge');

mergePdfs(workerData.inputs, workerData.output, (progress) => {
  parentPort.postMessage({ type: 'progress', ...progress });
}).then(() => {
  parentPort.postMessage({ type: 'done' });
}).catch((error) => {
  parentPort.postMessage({ type: 'error', message: error.message });
});
