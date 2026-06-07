const { app, BrowserWindow, screen, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

let win;
let setupWin;
let tray;
let cursorTimer;

// Settings that are the same for every couple (relay URL + default corner).
// Baked at build time by scripts/gen-config.js.
let DEFAULTS = { serverUrl: 'wss://kittenbuddy.dedyn.io', corner: 'bottom-right' };
try { DEFAULTS = Object.assign(DEFAULTS, require('./config.defaults.json')); } catch { /* use built-ins */ }

// ---------------------------------------------------------------------------
// Per-couple pairing config, saved on THIS machine (so the same installer
// works for everyone). Holds: name, partnerName, code, corner.
// ---------------------------------------------------------------------------
function userConfigPath() {
  return path.join(app.getPath('userData'), 'pairing.json');
}
function loadUserConfig() {
  try { return JSON.parse(fs.readFileSync(userConfigPath(), 'utf8')); } catch { return null; }
}
function saveUserConfig(cfg) {
  fs.writeFileSync(userConfigPath(), JSON.stringify(cfg, null, 2));
}
function mergedConfig() {
  return Object.assign({}, DEFAULTS, loadUserConfig() || {});
}
function isPaired() {
  const u = loadUserConfig();
  return !!(u && u.code && u.name);
}

function createTray() {
  // macOS: an emoji title in the menu bar (no icon file needed).
  // Windows/Linux: a real icon image, otherwise there'd be nothing to click
  // to reach the Quit menu.
  let img = nativeImage.createEmpty();
  if (process.platform !== 'darwin') {
    img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  }
  tray = new Tray(img);
  if (process.platform === 'darwin') tray.setTitle(' 🐱');
  tray.setToolTip('Kitten Buddy');

  const send = (cmd, arg) => win && win.webContents.send('tray-command', cmd, arg);
  const messages = [
    'miss you 💕', 'good morning ☀️', 'good night 🌙',
    'thinking of you 🥰', 'come online 🥺', 'love you ❤️',
  ];

  let paused = false;
  const buildMenu = () => Menu.buildFromTemplate([
    { label: 'Send a heart 💕', enabled: !!win, click: () => send('heart') },
    { label: 'Send kitty to visit 🐾', enabled: !!win, click: () => send('visit') },
    { label: 'Cuddle together 🤍', enabled: !!win, click: () => send('cuddle') },
    { label: 'Send a message 💬', enabled: !!win,
      submenu: messages.map((t) => ({ label: t, click: () => send('bubble', t) })) },
    { type: 'separator' },
    { label: paused ? 'Resume kitty' : 'Pause kitty (rest in corner)',
      enabled: !!win,
      click: () => {
        paused = !paused;
        send(paused ? 'pause' : 'resume');
        tray.setContextMenu(buildMenu());
      } },
    { label: 'Pairing & names…', click: () => openSetup() },
    { type: 'separator' },
    { label: 'Quit Kitten Buddy', click: () => app.quit() },
  ]);
  tray.setContextMenu(buildMenu());
  // Expose so other code (e.g. after saving setup) can refresh enabled states.
  createTray._rebuild = () => tray.setContextMenu(buildMenu());
}

// ---------------------------------------------------------------------------
// First-run / settings window: a normal, focusable, framed window where the
// couple enters their names and creates or joins a private pairing code.
// (The kitten overlay itself is click-through, so it can't host a form.)
// ---------------------------------------------------------------------------
function openSetup() {
  if (setupWin && !setupWin.isDestroyed()) { setupWin.focus(); return; }
  setupWin = new BrowserWindow({
    width: 460,
    height: 640,
    resizable: false,
    fullscreenable: false,
    title: 'Kitten Buddy — Pairing',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  setupWin.loadFile(path.join(__dirname, 'renderer', 'setup.html'));
  setupWin.on('closed', () => { setupWin = null; });
}

function createWindow() {
  // Cover the entire primary display so the kitten can roam anywhere.
  const display = screen.getPrimaryDisplay();
  const { x, y, width, height } = display.bounds;

  win = new BrowserWindow({
    x,
    y,
    width,
    height,
    transparent: true,      // see-through background
    frame: false,           // no title bar / borders
    hasShadow: false,
    resizable: false,
    movable: false,
    skipTaskbar: true,      // don't show in dock/taskbar as a window
    focusable: false,       // never steal focus from what you're doing
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Float above virtually everything, including most fullscreen apps.
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // PERMANENTLY let every mouse event pass THROUGH the window to whatever is
  // underneath. The overlay can never receive a click/scroll, so it is
  // physically incapable of blocking or interrupting the user's real work.
  // (We detect petting from the streamed cursor position, not from clicks.)
  win.setIgnoreMouseEvents(true, { forward: true });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.on('closed', () => { win = null; });

  // Push the global cursor position to the renderer ~60x/sec.
  if (cursorTimer) clearInterval(cursorTimer);
  cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    // Convert global screen coords to coords relative to our window.
    win.webContents.send('cursor', { x: p.x - x, y: p.y - y });
  }, 16);
}

// Renderer asks (synchronously, before its scripts run) for the live config.
ipcMain.on('get-config', (e) => { e.returnValue = mergedConfig(); });

// Setup window saves the couple's identity, then we (re)launch the overlay.
ipcMain.handle('save-config', (_e, cfg) => {
  const clean = {
    name: String(cfg.name || '').trim().slice(0, 40),
    partnerName: String(cfg.partnerName || '').trim().slice(0, 40),
    code: String(cfg.code || '').trim(),
    corner: cfg.corner || DEFAULTS.corner,
  };
  saveUserConfig(clean);

  if (win && !win.isDestroyed()) win.webContents.reload();  // pick up new identity
  else createWindow();
  if (createTray._rebuild) createTray._rebuild();
  if (setupWin && !setupWin.isDestroyed()) setupWin.close();
  return true;
});

app.whenReady().then(() => {
  // Run as a background utility: no dock icon, just the menu-bar kitten.
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  // In the shipped app, start automatically on login so the pet is always there.
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true });

  createTray();
  if (isPaired()) createWindow();
  else openSetup();           // very first launch: ask who you are + pair up
});

app.on('window-all-closed', () => {
  // Don't quit just because the setup window closed; the tray keeps us alive.
  // (On Windows/Linux there's a real tray icon to quit from.)
});

ipcMain.on('quit', () => app.quit());
