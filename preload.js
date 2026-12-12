const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('joy', {
  get: () => ipcRenderer.invoke('get'),
  set: p => ipcRenderer.invoke('set', p),
  do: n => ipcRenderer.send('do', n),
  onState: f => ipcRenderer.on('state', (_, v) => f(v))
});
