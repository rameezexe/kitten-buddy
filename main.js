const { app, BrowserWindow, screen, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');

let win;
let tray;
let cursorTimer;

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
    { label: 'Send a heart 💕', click: () => send('heart') },
    { label: 'Send kitty to visit 🐾', click: () => send('visit') },
    { label: 'Cuddle together 🤍', click: () => send('cuddle') },
    { label: 'Send a message 💬',
      submenu: messages.map((t) => ({ label: t, click: () => send('bubble', t) })) },
    { type: 'separator' },
    { label: paused ? 'Resume kitty' : 'Pause kitty (rest in corner)',
      click: () => {
        paused = !paused;
        send(paused ? 'pause' : 'resume');
        tray.setContextMenu(buildMenu());
      } },
    { type: 'separator' },
    { label: 'Quit Kitten Buddy', click: () => app.quit() },
  ]);
  tray.setContextMenu(buildMenu());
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

  // Push the global cursor position to the renderer ~60x/sec.
  cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    // Convert global screen coords to coords relative to our window.
    win.webContents.send('cursor', { x: p.x - x, y: p.y - y });
  }, 16);
}

app.whenReady().then(() => {
  // Run as a background utility: no dock icon, just the menu-bar kitten.
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  // In the shipped app, start automatically on login so the pet is always there.
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true });
  createWindow();
  createTray();
});

app.on('window-all-closed', () => {
  if (cursorTimer) clearInterval(cursorTimer);
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.on('quit', () => app.quit());
