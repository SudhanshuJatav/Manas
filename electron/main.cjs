const { app, BrowserWindow, dialog, ipcMain, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const { spawn, execSync } = require('child_process');
const http = require('http');

let enginePort = parseInt(process.env.MANAS_ENGINE_PORT || '18420', 10);
let engineUrl = `http://127.0.0.1:${enginePort}`;
let engineProc = null;
let mainWindow = null;

function findFreePort(preferred) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => {
      const srv2 = net.createServer();
      srv2.listen(0, '127.0.0.1', () => {
        const port = srv2.address().port;
        srv2.close(() => resolve(port));
      });
    });
    srv.listen(preferred, '127.0.0.1', () => {
      srv.close(() => resolve(preferred));
    });
  });
}

function resolvePaths() {
  const isPackaged = app.isPackaged;
  const baseDir = isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
  const binName = process.platform === 'win32' ? 'manas-engine.exe' : 'manas-engine';

  // Check bundled PyInstaller binary first (zero-Python standalone mode!)
  const bundledBinCandidates = [
    path.join(baseDir, 'bin', 'manas-engine', binName),
    path.join(baseDir, 'bin', binName),
    path.join(baseDir, 'engine-bin', 'manas-engine', binName),
  ];
  const bundledBin = bundledBinCandidates.find((p) => fs.existsSync(p)) || null;

  return {
    baseDir,
    bundledBin,
    engineDir: path.join(baseDir, 'engine'),
    assetDir: path.join(baseDir, 'assets', 'makehuman_cc0'),
    uiIndex: path.join(__dirname, '..', 'app', 'dist', 'index.html'),
    iconPath: path.join(baseDir, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
  };
}

function findPython() {
  if (process.env.MANAS_PYTHON) return process.env.MANAS_PYTHON;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function waitForEngine(url, timeoutMs = 45000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (engineProc && engineProc.exitCode !== null) {
        reject(new Error(`Manas engine exited unexpectedly with code ${engineProc.exitCode}`));
        return;
      }
      const req = http.get(`${url}/api/health`, (res) => {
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
          reject(new Error('Timed out waiting for Manas 3D engine to start'));
        } else {
          setTimeout(tick, 250);
        }
      });
      req.end();
    };
    tick();
  });
}

async function startEngineSidecar() {
  if (process.env.MANAS_EXTERNAL_ENGINE === '1') {
    return;
  }
  enginePort = await findFreePort(enginePort);
  engineUrl = `http://127.0.0.1:${enginePort}`;

  const { bundledBin, engineDir, assetDir } = resolvePaths();
  const env = {
    ...process.env,
    MANAS_ASSET_DIR: assetDir,
    MANAS_ANIM_LIB_DIR: path.join(app.getPath('userData'), 'saved_animations'),
    MANAS_WARDROBE_DIR: path.join(app.getPath('userData'), 'saved_wardrobe'),
    MANAS_HAIR_DIR: path.join(app.getPath('userData'), 'saved_hairstyles'),
    MANAS_CHARACTERS_DIR: path.join(app.getPath('userData'), 'saved_characters'),
    MANAS_ENGINE_PORT: String(enginePort),
    MANAS_ENGINE_HOST: '127.0.0.1',
    PYTHONUNBUFFERED: '1',
  };

  let stderrLog = '';

  if (bundledBin) {
    // Standalone packaged binary — ZERO Python installation needed!
    engineProc = spawn(bundledBin, [], {
      cwd: path.dirname(bundledBin),
      env,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } else {
    // Development fallback using local Python
    const py = findPython();
    engineProc = spawn(py, ['-m', 'manas_engine.server'], {
      cwd: engineDir,
      env: { ...env, PYTHONPATH: engineDir },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  }

  engineProc.stdout.on('data', (d) => process.stdout.write(`[Manas Engine] ${d}`));
  engineProc.stderr.on('data', (d) => {
    stderrLog += d.toString();
    process.stderr.write(`[Manas Engine] ${d}`);
  });

  try {
    await waitForEngine(engineUrl, 45000);
  } catch (err) {
    throw new Error(`${err.message}\n${stderrLog.slice(-600)}`);
  }
}

function stopEngineSidecar() {
  if (!engineProc) return;
  const pid = engineProc.pid;
  try {
    if (process.platform === 'win32' && pid) {
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
    } else if (!engineProc.killed) {
      engineProc.kill('SIGTERM');
    }
  } catch (_) {
    // Process already exited
  }
  engineProc = null;
}

const SPLASH_HTML = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html>
<head><meta charset="utf-8"><title>Manas</title>
<style>
  body { margin:0; height:100vh; display:flex; align-items:center; justify-content:center;
    background:#09090b; color:#fafafa; font-family:-apple-system,BlinkMacSystemFont,'Inter','Segoe UI',sans-serif; }
  .card { text-align:center; padding:40px 48px; border-radius:24px; background:#141417; border:1px solid rgba(255,255,255,0.10); box-shadow:0 24px 64px rgba(0,0,0,0.65); }
  .badge { width:68px; height:68px; margin:0 auto 20px; border-radius:18px;
    background:#ffffff; color:#09090b; font-size:34px; font-weight:800;
    display:flex; align-items:center; justify-content:center; letter-spacing:-1px; }
  h1 { margin:0 0 8px; font-size:20px; letter-spacing:3px; font-weight:700; color:#ffffff; }
  p { margin:0; font-size:13px; color:#a1a1aa; }
</style></head>
<body><div class="card"><div class="badge">M</div><h1>MANAS</h1><p>Starting 3D character engine &amp; loading assets…</p></div></body>
</html>`)}`;

async function createWindow() {
  const { uiIndex, iconPath } = resolvePaths();
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    title: 'Manas — Procedural 3D Character Studio for Godot 4',
    backgroundColor: '#09090b',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  await mainWindow.loadURL(SPLASH_HTML);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  try {
    await startEngineSidecar();
    const devUrl = process.env.MANAS_DEV_URL;
    if (devUrl) {
      await mainWindow.loadURL(devUrl);
    } else {
      await mainWindow.loadFile(uiIndex);
    }
  } catch (err) {
    console.error('Failed to start Manas engine:', err);
    dialog.showErrorBox(
      'Manas Engine Startup Error',
      `Could not start the Manas 3D engine.\n\nDetails:\n${err.message}`
    );
  }
}

ipcMain.handle('manas:pickDirectory', async (_evt, title) => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: title || 'Select Godot Export Folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
});

ipcMain.handle('manas:pickSaveFile', async (_evt, defaultFilename, title) => {
  const safeDefault = (defaultFilename || 'Manas_Character.glb').endsWith('.glb')
    ? (defaultFilename || 'Manas_Character.glb')
    : `${defaultFilename || 'Manas_Character'}.glb`;
  const res = await dialog.showSaveDialog(mainWindow, {
    title: title || 'Save Character as .GLB',
    defaultPath: safeDefault,
    filters: [
      { name: 'glTF Binary (.glb)', extensions: ['glb'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (res.canceled || !res.filePath) return null;
  const parsed = path.parse(res.filePath);
  return {
    filePath: res.filePath,
    dir: parsed.dir,
    baseName: parsed.name,
  };
});

ipcMain.handle('manas:openFolder', async (_evt, folderPath) => {
  if (folderPath) await shell.openPath(folderPath);
});

ipcMain.handle('manas:getEngineUrl', () => engineUrl);

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  await createWindow();
});

app.on('window-all-closed', () => {
  stopEngineSidecar();
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  stopEngineSidecar();
});
