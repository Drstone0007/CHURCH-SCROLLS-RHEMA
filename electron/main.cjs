// Electron main-process entry point for future desktop packaging of VerseListener.
// Starts the bundled Express server (server.ts) on localhost:3000 and opens it in a native window.
// Note: Electron is intentionally not listed in package.json dependencies so web builds stay lean.

const { app, BrowserWindow, session } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');

let serverProcess = null;
const PORT = process.env.PORT || '3000';
const APP_URL = `http://127.0.0.1:${PORT}`;

function startBackend() {
  const serverEntry = path.join(__dirname, '..', 'server.ts');
  serverProcess = spawn(process.execPath, [serverEntry], {
    env: { ...process.env, NODE_ENV: 'production', PORT },
    stdio: 'inherit',
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 900,
    minHeight: 620,
    title: 'VerseListener',
    backgroundColor: '#07111d',
    vibrancy: 'under-window',
    visualEffectState: 'active',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Grant microphone permission for live speech detection
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === 'media');
  });

  win.loadURL(APP_URL);
}

app.whenReady().then(() => {
  startBackend();
  setTimeout(createWindow, 800);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
