const { contextBridge, ipcRenderer } = require('electron');

// The live, per-machine pairing config (saved names + code merged over the
// baked defaults). Fetched synchronously so it's ready before net.js/kitten.js
// run. This replaces the old build-time renderer/config.js.
contextBridge.exposeInMainWorld('CONFIG', ipcRenderer.sendSync('get-config'));

// A tiny, safe bridge between the Electron main process and the page.
contextBridge.exposeInMainWorld('buddy', {
  // Kitten overlay:
  onCursor: (cb) => ipcRenderer.on('cursor', (_e, pos) => cb(pos)),
  onTrayCommand: (cb) => ipcRenderer.on('tray-command', (_e, cmd, arg) => cb(cmd, arg)),
  quit: () => ipcRenderer.send('quit'),
  // Pairing/setup window:
  getConfig: () => ipcRenderer.sendSync('get-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),
});
