const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('zikr', {
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: change => ipcRenderer.invoke('settings:set', change),
  onSettings: fn => ipcRenderer.on('settings', (_event, settings) => fn(settings)),
  sounds: () => ipcRenderer.invoke('sounds'),
  interactive: isOn => ipcRenderer.send('mouse', isOn),
  quit: () => ipcRenderer.send('quit'),
  onShowNow: fn => ipcRenderer.on('show-now', () => fn()),
  onOpenSettings: fn => ipcRenderer.on('open-settings', () => fn()),
  mode: () => ipcRenderer.invoke('mode'),
  getLayout: () => ipcRenderer.invoke('layout:get'),
  onLayout: fn => ipcRenderer.on('layout', (_event, layout) => fn(layout)),
  dragStart: () => ipcRenderer.send('drag:start'),
  dragMove: (dx, dy) => ipcRenderer.send('drag:move', { dx, dy }),
  dragEnd: rect => ipcRenderer.send('drag:end', rect),
})
