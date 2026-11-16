const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const appDirectory = __dirname;
const appUrl = 'http://127.0.0.1:3000/index.html';
const appHealthUrl = 'http://127.0.0.1:3000/api/state';
const ollamaHealthUrl = 'http://127.0.0.1:11434/api/tags';
const whisperHealthUrl = 'http://127.0.0.1:8765/api/health';
const noBrowser = process.argv.includes('--no-browser') || process.argv.includes('--check-only');

function startDetached(executable, args, options = {}) {
  const child = spawn(executable, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    ...options,
  });
  child.unref();
  return child;
}

async function isReachable(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function waitFor(url, label, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isReachable(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  throw new Error(`${label} nie uruchomił się w wymaganym czasie.`);
}

function findOllama() {
  const candidates = [
    process.env.OLLAMA_EXE,
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe')
      : null,
    'ollama.exe',
  ].filter(Boolean);

  return candidates.find((candidate) => candidate === 'ollama.exe' || fs.existsSync(candidate));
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
    OLLAMA_MODEL: 'SpeakLeash/bielik-minitron-7B-v3.0-instruct:Q4_K_M',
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

async function ensureOllama() {
  if (await isReachable(ollamaHealthUrl)) {
    console.log('[splot.] Ollama działa.');
    return;
  }

  const ollama = findOllama();
  if (!ollama) {
    throw new Error('Nie znaleziono Ollamy. Zainstaluj ją lub ustaw zmienną OLLAMA_EXE.');
  }

  console.log('[splot.] Uruchamiam Ollamę...');
  startDetached(ollama, ['serve']);
  await waitFor(ollamaHealthUrl, 'Ollama', 20_000);
}

async function ensureWhisper() {
  if (await isReachable(whisperHealthUrl)) {
    console.log('[splot.] Maxima Whisper działa.');
    return;
  }

  const engine = findWhisperEngine();
  if (!engine) {
    throw new Error('Nie znaleziono Maxima Local Whisper Engine. Ustaw SPLOT_WHISPER_ENGINE_DIR.');
  }

  console.log('[splot.] Uruchamiam Maxima Whisper...');
  startDetached(engine.python, [engine.server], {
    cwd: engine.directory,
    env: whisperEnvironment(engine),
  });
  await waitFor(whisperHealthUrl, 'Maxima Whisper', 30_000);
}

async function ensureApp() {
  if (await isReachable(appHealthUrl)) {
    console.log('[splot.] Serwer aplikacji działa.');
    return;
  }

  console.log('[splot.] Uruchamiam aplikację...');
  const commandProcessor = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe';
  startDetached(commandProcessor, ['/d', '/s', '/c', 'npm.cmd run dev'], {
    cwd: appDirectory,
  });
  await waitFor(appHealthUrl, 'Aplikacja splot', 35_000);
}

function openBrowser() {
  const commandProcessor = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe';
  startDetached(commandProcessor, ['/d', '/s', '/c', 'start', '', appUrl]);
}

async function main() {
  await ensureOllama();
  await ensureWhisper();
  await ensureApp();

  const state = await fetch(appHealthUrl).then((response) => response.json());
  if (!state.ai_available) {
    throw new Error(`Ollama działa, ale nie znaleziono modelu: ${state.ai_model || 'Bielik'}.`);
  }

  console.log(`[splot.] Bielik gotowy: ${state.ai_model}`);
  if (!noBrowser) openBrowser();
  console.log(`[splot.] ${appUrl}`);
}

main().catch((error) => {
  console.error(`[splot.] Błąd: ${error.message}`);
  process.exitCode = 1;
});
