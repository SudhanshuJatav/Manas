const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

const ENGINE_PORT = process.env.MANAS_ENGINE_PORT || '18420';
const ENGINE_URL = `http://127.0.0.1:${ENGINE_PORT}`;
let engineProc = null;
let mainWindow = null;

function resolvePaths() {
  const isPackaged = app.isPackaged;
  const baseDir = isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
  return {
    engineDir: path.join(baseDir, 'engine'),
    assetDir: path.join(baseDir, 'assets', 'makehuman_cc0'),
    uiIndex: isPackaged
      ? path.join(__dirname, '..', 'app', 'dist', 'index.html')
      : path.join(__dirname, '..', 'app', 'dist', 'index.html'),
  };
}

function findPython() {
  if (process.env.MANAS_PYTHON) return process.env.MANAS_PYTHON;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function waitForEngine(timeoutMs = 20000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(`${ENGINE_URL}/api/health`, (res) => {
        if (res.statusCode === 200) {
          resolve(true);
        } else if (Date.now() - started > timeoutMs) {
          reject(new Error(`Engine returned status ${res.statusCode}`));
        } else {
          setTimeout(tick, 250);
        }
      });
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error('Timed out waiting for Manas Python engine'));
        } else {
          setTimeout(tick, 250);
        }
      });
      req.end();
    };
    tick();
  });
}

function startEngineSidecar() {
  if (process.env.MANAS_EXTERNAL_ENGINE === '1') {
    return Promise.resolve();
  }
  const { engineDir, assetDir } = resolvePaths();
  const py = findPython();
  const env = {
    ...process.env,
    PYTHONPATH: engineDir,
    MANAS_ASSET_DIR: assetDir,
    MANAS_ENGINE_PORT: ENGINE_PORT,
    PYTHONUNBUFFERED: '1',
  };

  engineProc = spawn(py, ['-m', 'manas_engine.server'], {
    cwd: engineDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  engineProc.stdout.on('data', (d) => process.stdout.write(`[Manas Engine] ${d}`));
  engineProc.stderr.on('data', (d) => process.stderr.write(`[Manas Engine] ${d}`));
  engineProc.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`Manas Python engine exited with code ${code}`);
    }
  });

  return waitForEngine(25000);
}

function stopEngineSidecar() {
  if (engineProc && !engineProc.killed) {
    engineProc.kill();
    engineProc = null;
  }
}

async function createWindow() {
  const { uiIndex } = resolvePaths();
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    title: 'Manas — Procedural 3D Character Studio for Godot 4',
    backgroundColor: '#0e1015',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.MANAS_DEV_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    await mainWindow.loadFile(uiIndex);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Native desktop folder picker for direct Godot project export
ipcMain.handle('manas:pickDirectory', async (_evt, title) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: title || 'Select Godot Export Folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
});

ipcMain.handle('manas:openFolder', async (_evt, folderPath) => {
  if (folderPath) await shell.openPath(folderPath);
});

ipcMain.handle('manas:getEngineUrl', () => ENGINE_URL);

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  try {
    await startEngineSidecar();
  } catch (err) {
    console.error('Failed to start Manas Python engine:', err);
    dialog.showErrorBox(
      'Manas Engine Error',
      `Could not start Python geometry engine.\nEnsure Python 3.10+ and engine/requirements.txt are installed.\n\nDetails: ${err.message}`
    );
  }
  await createWindow();
});

app.on('window-all-closed', () => {
  stopEngineSidecar();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  stopEngineSidecar();
});
