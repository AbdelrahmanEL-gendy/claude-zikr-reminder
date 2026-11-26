const { app, BrowserWindow, ipcMain, screen } = require('electron')
const fs = require('fs')
const path = require('path')
const { pathToFileURL } = require('url')

// Settings live in one place whether the island runs from source or packaged.
app.setPath('userData', path.join(app.getPath('appData'), 'zikr-island'))

// One island at a time: a second launch hands its arguments to the first.
if (!app.requestSingleInstanceLock({ show: process.argv.includes('--show') })) {
  app.quit()
  return
}

// No Dock icon or app switcher entry on a Mac: it is an accessory, not an app.
if (process.platform === 'darwin') app.dock?.hide()

const W = 460
const H = 300
// The mod passes its sounds folder; from source it sits beside this folder.
const soundsArg = process.argv.find(a => a.startsWith('--sounds='))
const SOUNDS = soundsArg ? soundsArg.slice('--sounds='.length) : path.join(__dirname, '..', 'sounds')
const DEFAULTS = { every: 900, position: 'top-center', theme: 'dark', color: '#1c2a48', voice: true, paused: false, index: 0 }

let win = null

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')

function loadSettings() {
  try {
    const text = fs.readFileSync(settingsFile(), 'utf8')
    return { ...DEFAULTS, ...JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) }
  } catch {
    return { ...DEFAULTS }
  }
}

function saveSettings(settings) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2))
}

// The window is a transparent box the island draws inside; top positions
// touch the screen's very top edge, like a notch.
function place(position) {
  const display = screen.getPrimaryDisplay()
  const { bounds, workArea } = display
  const x = position.endsWith('left')
    ? workArea.x + 16
    : position.endsWith('right')
      ? workArea.x + workArea.width - W - 16
      : Math.round(bounds.x + (bounds.width - W) / 2)
  const y = position.startsWith('top') ? bounds.y : workArea.y + workArea.height - H
  win.setBounds({ x, y, width: W, height: H })
}

function recordings() {
  try {
    return fs.readdirSync(SOUNDS).filter(name => /^\d\d\.(mp3|m4a|wav|ogg)$/i.test(name))
  } catch {
    return []
  }
}

app.whenReady().then(() => {
  win = new BrowserWindow({
    width: W,
    height: H,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    title: 'Zikr',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  win.setIgnoreMouseEvents(true, { forward: true })
  place(loadSettings().position)
  if (process.env.ZIKR_DEBUG) {
    win.webContents.on('console-message', e => console.log('renderer', e.level, e.message))
  }
  win.loadFile(path.join(__dirname, 'index.html'))
  win.once('ready-to-show', () => {
    win.showInactive()
    if (process.argv.includes('--show')) win.webContents.send('show-now')
  })

  screen.on('display-metrics-changed', () => place(loadSettings().position))
})

app.on('second-instance', (_event, argv, _cwd, extra) => {
  if (process.env.ZIKR_DEBUG) console.log('second-instance', JSON.stringify({ argv, extra }))
  if (!win) return
  if (argv.includes('--show') || extra?.show) win.webContents.send('show-now')
  // Debug only: press a control by id, to check a state without a mouse.
  const press = process.env.ZIKR_DEBUG && argv.find(a => a.startsWith('--press='))
  if (press) win.webContents.executeJavaScript(`document.getElementById(${JSON.stringify(press.slice(8))}).click()`)
})

ipcMain.handle('settings:get', () => loadSettings())
ipcMain.handle('settings:set', (_event, change) => {
  const merged = { ...loadSettings(), ...change }
  saveSettings(merged)
  if (change.position) place(merged.position)
  return merged
})
ipcMain.handle('sounds', () => ({ base: pathToFileURL(SOUNDS + path.sep).href, files: recordings() }))
ipcMain.on('mouse', (_event, isInteractive) => {
  win?.setIgnoreMouseEvents(!isInteractive, { forward: true })
})
ipcMain.on('quit', () => app.quit())

app.on('window-all-closed', () => app.quit())
