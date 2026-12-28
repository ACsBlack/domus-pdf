const { parentPort, workerData } = require('node:worker_threads');
const { editPdf } = require('./edit');

editPdf(workerData.bytes, workerData.edits, workerData.output).then(() => {
  parentPort.postMessage({ type: 'done' });
}).catch((error) => {
  parentPort.postMessage({ type: 'error', message: error.message });
});
