const { contextBridge, ipcRenderer } = require('electron');

// A tiny, safe bridge between the Electron main process and the page.
// The page can subscribe to cursor updates and ask the app to quit,
// but it has no other access to Node/Electron internals.
contextBridge.exposeInMainWorld('buddy', {
  onCursor: (cb) => ipcRenderer.on('cursor', (_e, pos) => cb(pos)),
  onTrayCommand: (cb) => ipcRenderer.on('tray-command', (_e, cmd, arg) => cb(cmd, arg)),
  quit: () => ipcRenderer.send('quit'),
});
