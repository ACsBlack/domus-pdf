const { parentPort, workerData } = require('node:worker_threads');
const { prepareForm } = require('./form');

prepareForm(workerData.bytes, workerData.fields, workerData.output)
  .then(() => parentPort.postMessage({ type: 'done' }))
  .catch((error) => parentPort.postMessage({ type: 'error', message: error.message }));
