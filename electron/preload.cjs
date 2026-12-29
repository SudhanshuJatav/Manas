const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('manasDesktop', {
  isElectron: true,
  getEngineUrl: () => ipcRenderer.invoke('manas:getEngineUrl'),
  pickDirectory: (title) => ipcRenderer.invoke('manas:pickDirectory', title),
  openFolder: (folderPath) => ipcRenderer.invoke('manas:openFolder', folderPath),
});
