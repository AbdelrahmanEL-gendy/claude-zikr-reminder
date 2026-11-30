const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require('electron')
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
// Two ways to run. The Claude Code plugin opens the island and passes its
// sounds folder; it lives and dies with the Claude session. Installed on its
// own (the download on growna.ai/zikr), it is a small app with a tray or
// menu-bar icon, its sounds packed inside, and it can start with the computer.
const soundsArg = process.argv.find(a => a.startsWith('--sounds='))
const MANAGED = Boolean(soundsArg)
const SOUNDS = soundsArg
  ? soundsArg.slice('--sounds='.length)
  : app.isPackaged
    ? path.join(process.resourcesPath, 'sounds')
    : path.join(__dirname, '..', 'sounds')
const DEFAULTS = { loginAsked: false, every: 900, position: 'top-center', spot: null, theme: 'dark', color: '#1c2a48', voice: true, paused: false, index: 0 }

let win = null
let tray = null

// ---------- the standalone app's tray / menu-bar icon ----------

function showIsland() {
  if (win && !win.isVisible()) win.showInactive()
  refreshTray()
}

function hideIsland() {
  win?.hide()
  refreshTray()
}

function refreshTray() {
  if (!tray) return
  const isMac = process.platform === 'darwin'
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show a zikr now', click: () => { showIsland(); win.webContents.send('show-now') } },
    { label: 'Settings', click: () => { showIsland(); win.webContents.send('open-settings') } },
    win?.isVisible()
      ? { label: 'Hide the island', click: hideIsland }
      : { label: 'Show the island', click: showIsland },
    { type: 'separator' },
    {
      label: isMac ? 'Open at login' : 'Start with my computer',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      enabled: app.isPackaged,
      click: item => { app.setLoginItemSettings({ openAtLogin: item.checked }); refreshTray() },
    },
    { type: 'separator' },
    { label: 'Quit Zikr Island', click: () => app.quit() },
  ]))
}

function buildTray() {
  const isMac = process.platform === 'darwin'
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icons', isMac ? 'trayTemplate.png' : 'tray.png'))
  if (isMac) icon.setTemplateImage(true)
  tray = new Tray(icon)
  tray.setToolTip('Zikr Island')
  // Windows: a left click brings the island back and shows a zikr.
  tray.on('click', () => { if (!isMac) { showIsland(); win.webContents.send('show-now') } })
  refreshTray()
}

// The first time the installed app runs, it starts with the computer, as a
// reminder should. The tray menu turns it off.
function firstRunLogin() {
  const s = loadSettings()
  if (!app.isPackaged || s.loginAsked) return
  app.setLoginItemSettings({ openAtLogin: true })
  saveSettings({ ...s, loginAsked: true })
}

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

// The resting pill and the open card, as the page draws them. On the left
// and right edges the pill stands upright: SIDE_W wide, SIDE_H tall.
const PILL_W = 132
const PILL_H = 32
const SIDE_W = 32
const SIDE_H = 120
const CARD_W = 392
const CARD_MAX_H = 258 // the settings view, the tallest state
// Where the page puts the island inside the window, per layout.
const INSET_SIDE = 16 // left or right aligned
const INSET_FLOAT = 8 // top offset of a floating island
const INSET_BOTTOM = 20 // bottom offset of a bottom-anchored floating island
// How close to an edge a drop has to land to stick to it.
const STICK = 56

let layout = { edge: 'top', align: 'center', cross: 0 }

function applyLayout(next, bounds) {
  layout = { cross: 0, ...next }
  win.setBounds({ x: Math.round(bounds.x), y: Math.round(bounds.y), width: W, height: H })
  win.webContents.send('layout', layout)
}

// The window is a transparent box the island draws inside; top positions
// touch the screen's very top edge, like a notch.
function place(position, spot) {
  if (position === 'custom' && spot) return placeAt(spot)
  const display = screen.getPrimaryDisplay()
  const { bounds, workArea } = display
  const x = position.endsWith('left')
    ? workArea.x + 16
    : position.endsWith('right')
      ? workArea.x + workArea.width - W - 16
      : Math.round(bounds.x + (bounds.width - W) / 2)
  const y = position.startsWith('top') ? bounds.y : workArea.y + workArea.height - H
  const [edge, align = 'center'] = position.split('-')
  applyLayout({ edge, align }, { x, y })
}

const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)

// Which way a top or bottom island opens so its card stays on screen.
function alignFor(cx, workArea) {
  if (cx - CARD_W / 2 < workArea.x + 8) return 'left'
  if (cx + CARD_W / 2 > workArea.x + workArea.width - 8) return 'right'
  return 'center'
}

function winXFor(align, cx) {
  if (align === 'center') return cx - W / 2
  if (align === 'left') return cx - PILL_W / 2 - INSET_SIDE
  return cx + PILL_W / 2 + INSET_SIDE - W
}

// A spot chosen by hand: the pill's centre in screen points, and the edge it
// sticks to, if any. Stuck to an edge it is a notch on that edge and its card
// opens away from it; anywhere else it floats as a rounded pill. Returns the
// spot as actually placed, kept on screen.
function placeAt(spot) {
  const display = screen.getDisplayNearestPoint({ x: Math.round(spot.cx), y: Math.round(spot.cy) })
  const { bounds, workArea } = display
  const right = workArea.x + workArea.width
  const bottom = workArea.y + workArea.height

  if (spot.dock === 'left' || spot.dock === 'right') {
    // the card is centred on the pill, so keep room for it above and below
    const cy = clamp(spot.cy, workArea.y + CARD_MAX_H / 2, bottom - CARD_MAX_H / 2)
    const winY = clamp(cy - H / 2, workArea.y, bottom - H)
    const winX = spot.dock === 'left' ? workArea.x : right - W
    applyLayout({ edge: spot.dock, align: 'center', cross: Math.round(cy - winY) }, { x: winX, y: winY })
    return { cx: spot.dock === 'left' ? workArea.x + SIDE_W / 2 : right - SIDE_W / 2, cy, dock: spot.dock }
  }

  const cx = clamp(spot.cx, workArea.x + PILL_W / 2, right - PILL_W / 2)
  const align = alignFor(cx, workArea)
  const winX = winXFor(align, cx)

  if (spot.dock === 'top') {
    applyLayout({ edge: 'top', align }, { x: winX, y: bounds.y })
    return { cx, cy: bounds.y + PILL_H / 2, dock: 'top' }
  }
  if (spot.dock === 'bottom') {
    applyLayout({ edge: 'dock-bottom', align }, { x: winX, y: bottom - H })
    return { cx, cy: bottom - PILL_H / 2, dock: 'bottom' }
  }

  // Floating: it opens downwards, or upwards when low on the screen.
  const top = clamp(spot.cy - PILL_H / 2, workArea.y, bottom - PILL_H)
  const opensDown = top + H - INSET_FLOAT <= bottom
  const winY = opensDown ? top - INSET_FLOAT : top + PILL_H + INSET_BOTTOM - H
  applyLayout({ edge: opensDown ? 'float' : 'bottom', align }, { x: winX, y: winY })
  return { cx, cy: top + PILL_H / 2, dock: null }
}

// Where a drop lands: stuck to the nearest edge within reach, or floating.
function spotFromDrop(pill) {
  const cx = pill.x + pill.w / 2
  const cy = pill.y + pill.h / 2
  const { bounds, workArea } = screen.getDisplayNearestPoint({ x: Math.round(cx), y: Math.round(cy) })
  const gaps = {
    top: pill.y - bounds.y,
    bottom: workArea.y + workArea.height - (pill.y + pill.h),
    left: pill.x - workArea.x,
    right: workArea.x + workArea.width - (pill.x + pill.w),
  }
  const [edge, gap] = Object.entries(gaps).sort((a, b) => a[1] - b[1])[0]
  return { cx, cy, dock: gap < STICK ? edge : null, nearNotch: edge === 'top' && gap < STICK && Math.abs(cx - (bounds.x + bounds.width / 2)) < 90 }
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
  const start = loadSettings()
  place(start.position, start.spot)
  if (process.env.ZIKR_DEBUG) {
    win.webContents.on('console-message', e => console.log('renderer', e.level, e.message))
  }
  win.loadFile(path.join(__dirname, 'index.html'))
  if (!MANAGED) {
    buildTray()
    firstRunLogin()
  }
  win.once('ready-to-show', () => {
    win.showInactive()
    refreshTray()
    if (process.argv.includes('--show')) win.webContents.send('show-now')
  })

  screen.on('display-metrics-changed', () => {
    const s = loadSettings()
    place(s.position, s.spot)
  })
})

app.on('second-instance', (_event, argv, _cwd, extra) => {
  if (process.env.ZIKR_DEBUG) console.log('second-instance', JSON.stringify({ argv, extra }))
  if (!win) return
  // Opening the app again (its shortcut, or /zikr) brings a hidden island back.
  showIsland()
  if (argv.includes('--show') || extra?.show) win.webContents.send('show-now')
  // Debug only: press a control by id, to check a state without a mouse.
  const press = process.env.ZIKR_DEBUG && argv.find(a => a.startsWith('--press='))
  if (press) win.webContents.executeJavaScript(`document.getElementById(${JSON.stringify(press.slice(8))}).click()`)
  // Debug only: press a button by its words, for the demo recording.
  const pressText = process.env.ZIKR_DEBUG && argv.find(a => a.startsWith('--press-text='))
  if (pressText) {
    const words = JSON.stringify(pressText.slice('--press-text='.length))
    win.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${words})?.click()`)
  }
  // Debug only: run test code in the page.
  const js = process.env.ZIKR_DEBUG && argv.find(a => a.startsWith('--js='))
  const jsFile = process.env.ZIKR_DEBUG && argv.find(a => a.startsWith('--js-file='))
  if (jsFile) win.webContents.executeJavaScript(fs.readFileSync(jsFile.slice('--js-file='.length), 'utf8')).then(r => console.log('js', JSON.stringify(r)), err => console.log('js error', String(err)))
  if (js) win.webContents.executeJavaScript(js.slice('--js='.length)).then(r => console.log('js', JSON.stringify(r)), err => console.log('js error', String(err)))
  const pressSel = process.env.ZIKR_DEBUG && argv.find(a => a.startsWith('--press-sel='))
  if (pressSel) win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(pressSel.slice('--press-sel='.length))})?.click()`)
})

ipcMain.handle('settings:get', () => loadSettings())
ipcMain.handle('settings:set', (_event, change) => {
  const merged = { ...loadSettings(), ...change }
  saveSettings(merged)
  if (change.position) place(merged.position, merged.spot)
  return merged
})
ipcMain.handle('layout:get', () => layout)

// Dragging the resting pill: the page reports how far the pointer moved and
// the window follows; on release the drop is placed, snapped and remembered.
let dragFrom = null
ipcMain.on('drag:start', () => {
  const b = win.getBounds()
  dragFrom = { x: b.x, y: b.y }
})
ipcMain.on('drag:move', (_event, d) => {
  if (dragFrom) win.setPosition(Math.round(dragFrom.x + d.dx), Math.round(dragFrom.y + d.dy))
})
ipcMain.on('drag:end', (_event, rect) => {
  dragFrom = null
  const b = win.getBounds()
  const pill = { x: b.x + rect.x, y: b.y + rect.y, w: rect.w, h: rect.h }
  const drop = spotFromDrop(pill)
  if (process.env.ZIKR_DEBUG) console.log('drop', JSON.stringify({ pill, drop }))
  const settings = loadSettings()
  if (drop.nearNotch) {
    // dropped near the top centre: back to the notch
    saveSettings({ ...settings, position: 'top-center' })
    place('top-center')
  } else {
    saveSettings({ ...settings, position: 'custom', spot: placeAt(drop) })
  }
  win.webContents.send('settings', loadSettings())
})
ipcMain.handle('sounds', () => ({ base: pathToFileURL(SOUNDS + path.sep).href, files: recordings() }))
ipcMain.on('mouse', (_event, isInteractive) => {
  win?.setIgnoreMouseEvents(!isInteractive, { forward: true })
})
ipcMain.handle('mode', () => (MANAGED ? 'plugin' : process.platform === 'darwin' ? 'mac' : 'windows'))
// The island's own remove button: with Claude it closes until the next
// session; installed on its own it hides, and the tray icon brings it back.
ipcMain.on('quit', () => (MANAGED ? app.quit() : hideIsland()))

app.on('window-all-closed', () => app.quit())
