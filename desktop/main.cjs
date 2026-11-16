const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, dialog, Menu, session, shell } = require('electron');

const BIELIK_MODEL = 'SpeakLeash/bielik-minitron-7B-v3.0-instruct:Q4_K_M';
const OLLAMA_URL = 'http://127.0.0.1:11434';
const WHISPER_URL = 'http://127.0.0.1:8765';
const SERVER_PORT = 31415;
const APP_URL = `http://127.0.0.1:${SERVER_PORT}/index.html`;

let mainWindow = null;
let backendProcess = null;
let ollamaProcess = null;
let whisperProcess = null;
let isQuitting = false;

function resourcePath(...segments) {
  if (app.isPackaged) return path.join(process.resourcesPath, ...segments);
  return path.join(__dirname, '..', ...segments);
}

function findOllamaExecutable() {
  const candidates = [
    process.env.OLLAMA_EXE,
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe')
      : null,
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate));
}

function findWhisperEngine() {
  const candidates = [
    process.env.SPLOT_WHISPER_ENGINE_DIR,
    process.env.USERPROFILE
      ? path.join(process.env.USERPROFILE, 'Desktop', 'moje projekty', 'skryptoriumMaxima', 'local-engine')
      : null,
  ].filter(Boolean);

  for (const directory of candidates) {
    const python = path.join(directory, '.venv', 'Scripts', 'python.exe');
    const server = path.join(directory, 'server.py');
    if (fs.existsSync(python) && fs.existsSync(server)) return { directory, python, server };
  }
  return null;
}

function whisperEnvironment(engine) {
  const environment = {
    ...process.env,
    ENGINE_MODEL: 'small',
    ENGINE_WARMUP: '1',
    ENGINE_FINE_SEGMENTS: '0',
    ENGINE_REPAIR_PASS: '0',
    ENGINE_FREE_OLLAMA_VRAM: '0',
    ENGINE_LANG: 'pl',
    OLLAMA_MODEL: BIELIK_MODEL,
  };
  const sitePackages = path.join(engine.directory, '.venv', 'Lib', 'site-packages');
  const nativeDirectories = [
    path.join(sitePackages, 'nvidia', 'cublas', 'bin'),
    path.join(sitePackages, 'nvidia', 'cuda_nvrtc', 'bin'),
    path.join(sitePackages, 'ctranslate2'),
  ].filter((directory) => fs.existsSync(directory));
  const pathKey = Object.keys(environment).find((key) => key.toLowerCase() === 'path') || 'Path';
  environment[pathKey] = [...nativeDirectories, environment[pathKey]].filter(Boolean).join(path.delimiter);
  return environment;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 2500) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function waitFor(url, label, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetchWithTimeout(url);
      if (response.ok) return response;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  throw new Error(`${label} nie uruchomił się w wymaganym czasie.`);
}

async function ensureOllama() {
  try {
    const response = await fetchWithTimeout(`${OLLAMA_URL}/api/tags`);
    if (response.ok) return response.json();
  } catch {}

  const executable = findOllamaExecutable();
  if (!executable) {
    throw new Error('Nie znaleziono Ollamy. Zainstaluj Ollamę lub ustaw zmienną OLLAMA_EXE.');
  }

  ollamaProcess = spawn(executable, ['serve'], {
    windowsHide: true,
    stdio: 'ignore',
  });

  const response = await waitFor(`${OLLAMA_URL}/api/tags`, 'Silnik Ollama', 25_000);
  return response.json();
}

async function ensureWhisper() {
  try {
    const response = await fetchWithTimeout(`${WHISPER_URL}/api/health`);
    if (response.ok) return response.json();
  } catch {}

  const engine = findWhisperEngine();
  if (!engine) {
    throw new Error('Nie znaleziono Local Whisper Engine Maxima. Ustaw SPLOT_WHISPER_ENGINE_DIR na katalog local-engine.');
  }

  whisperProcess = spawn(engine.python, [engine.server], {
    cwd: engine.directory,
    windowsHide: true,
    stdio: 'ignore',
    env: whisperEnvironment(engine),
  });

  const response = await waitFor(`${WHISPER_URL}/api/health`, 'Maxima Whisper Engine', 30_000);
  return response.json();
}

async function warmBielik() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    try {
      const health = await fetchWithTimeout(`${WHISPER_URL}/api/health`, {}, 3000).then((response) => response.json());
      if (health.modelLoaded && health.warmup?.status === 'done') break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 800));
  }

  const response = await fetchWithTimeout(
    `${OLLAMA_URL}/api/chat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: BIELIK_MODEL,
        stream: false,
        keep_alive: -1,
        messages: [{ role: 'user', content: 'Odpowiedz wyłącznie: OK' }],
        options: { temperature: 0, num_ctx: 4096, num_predict: 2 },
      }),
    },
    90_000
  );
  if (!response.ok) throw new Error(`Rozgrzewanie Bielika: HTTP ${response.status}`);
}

function ensureDesktopData() {
  const dataDirectory = path.join(app.getPath('userData'), 'data');
  const databaseFile = path.join(dataDirectory, 'brain-store.json');
  fs.mkdirSync(dataDirectory, { recursive: true });

  if (!fs.existsSync(databaseFile)) {
    const legacyDatabase = process.env.APPDATA
      ? path.join(process.env.APPDATA, 'splot. Bielik', 'data', 'brain-store.json')
      : null;
    const seedFile = resourcePath('seed-data', 'brain-store.json');

    if (legacyDatabase && fs.existsSync(legacyDatabase)) {
      fs.copyFileSync(legacyDatabase, databaseFile);
    } else if (fs.existsSync(seedFile)) {
      fs.copyFileSync(seedFile, databaseFile);
    }
  }

  return dataDirectory;
}

async function startBackend() {
  const serverFile = resourcePath('app-backend', 'server.cjs');
  const staticDirectory = resourcePath('app-ui');
  const dataDirectory = ensureDesktopData();

  if (!fs.existsSync(serverFile)) throw new Error(`Brak backendu aplikacji: ${serverFile}`);
  if (!fs.existsSync(path.join(staticDirectory, 'index.html'))) {
    throw new Error(`Brak interfejsu aplikacji: ${staticDirectory}`);
  }

  backendProcess = spawn(process.execPath, [serverFile], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      PORT: String(SERVER_PORT),
      SPLOT_DATA_DIR: dataDirectory,
      SPLOT_STATIC_DIR: staticDirectory,
      OLLAMA_BASE_URL: OLLAMA_URL,
      OLLAMA_MODEL: BIELIK_MODEL,
    },
  });

  backendProcess.stdout?.on('data', (chunk) => console.log(`[backend] ${chunk}`));
  backendProcess.stderr?.on('data', (chunk) => console.error(`[backend] ${chunk}`));

  await waitFor(`http://127.0.0.1:${SERVER_PORT}/api/state`, 'Lokalny backend', 30_000);
}

function createWindow() {
  Menu.setApplicationMenu(null);
  mainWindow = new BrowserWindow({
    title: 'splot. — Asystent AI',
    icon: resourcePath('app-icon', 'splot-assistant.png'),
    width: 1440,
    height: 920,
    minWidth: 920,
    minHeight: 680,
    show: false,
    backgroundColor: '#F7F6F2',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.loadURL(APP_URL);
}

function stopChildProcesses() {
  backendProcess?.kill();
  backendProcess = null;
  ollamaProcess?.kill();
  ollamaProcess = null;
  whisperProcess?.kill();
  whisperProcess = null;
}

async function bootstrap() {
  const tags = await ensureOllama();
  const modelInstalled = tags.models?.some((model) => model.name === BIELIK_MODEL);
  if (!modelInstalled) throw new Error(`W Ollamie nie znaleziono modelu ${BIELIK_MODEL}.`);

  await ensureWhisper();
  await startBackend();
  createWindow();
  void warmBielik().catch((error) => console.warn(error.message));
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    const localAppOrigin = `http://127.0.0.1:${SERVER_PORT}`;
    session.defaultSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
      return permission === 'media' && requestingOrigin.startsWith(localAppOrigin);
    });
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      callback(permission === 'media' && webContents.getURL().startsWith(localAppOrigin));
    });

    bootstrap().catch((error) => {
      dialog.showErrorBox('Nie udało się uruchomić splot.', error.message);
      app.quit();
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  stopChildProcesses();
});

app.on('window-all-closed', () => {
  if (!isQuitting) app.quit();
});
