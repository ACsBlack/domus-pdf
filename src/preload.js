const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('domus', {
  selectFiles: () => ipcRenderer.invoke('select-files'),
  selectViewerFile: () => ipcRenderer.invoke('select-viewer-file'),
  readViewerFile: (filePath) => ipcRenderer.invoke('read-viewer-file', filePath),
  confirmDiscardOrganization: () => ipcRenderer.invoke('confirm-discard-organization'),
  confirmDiscardChanges: () => ipcRenderer.invoke('confirm-discard-organization'),
  saveOrganizedPdf: (source, bytes, pages) => ipcRenderer.invoke('save-organized-pdf', source, bytes, pages),
  saveEditedPdf: (source, bytes, edits) => ipcRenderer.invoke('save-edited-pdf', source, bytes, edits),
  savePreparedForm: (source, bytes, fields) => ipcRenderer.invoke('save-prepared-form', source, bytes, fields),
  recognizeFormPage: (image) => ipcRenderer.invoke('recognize-form-page', image),
  openGovSigner: () => ipcRenderer.invoke('open-gov-signer'),
  onLaunchPdf: (callback) => {
    ipcRenderer.on('open-launch-pdf', (_event, result) => callback(result));
    ipcRenderer.send('viewer-ready');
  },
  describeDroppedFiles: (files) => ipcRenderer.invoke('describe-files', Array.from(files, (file) => webUtils.getPathForFile(file))),
  mergeFiles: (paths) => ipcRenderer.invoke('merge-files', paths),
  showInFolder: (filePath) => ipcRenderer.invoke('show-in-folder', filePath),
  onProgress: (callback) => ipcRenderer.on('merge-progress', (_event, progress) => callback(progress))
});
