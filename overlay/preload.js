const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('zikr', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: change => ipcRenderer.invoke('settings:set', change),
  sounds: () => ipcRenderer.invoke('sounds'),
  interactive: isOn => ipcRenderer.send('mouse', isOn),
  quit: () => ipcRenderer.send('quit'),
  onShowNow: fn => ipcRenderer.on('show-now', () => fn()),
})
