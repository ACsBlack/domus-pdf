const { parentPort, workerData } = require('node:worker_threads');
const { organizePdf } = require('./organize');

organizePdf(workerData.bytes, workerData.pages, workerData.output).then(() => {
  parentPort.postMessage({ type: 'done' });
}).catch((error) => {
  parentPort.postMessage({ type: 'error', message: error.message });
});
