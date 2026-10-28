const fs = require('fs');
const path = require('path');
const net = require('net');
const os = require('os');
const { exec, spawn } = require('child_process');
const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');

const APP_NAME = 'AirTone Studio';
const LOG_FILENAME = 'airtone-studio-desktop.log';
const RUNTIME_DIRNAME = 'runtime';

const getRuntimeBaseDir = () => {
  if (!process.pkg) return process.cwd();
  const execDir = path.dirname(process.execPath);
  if (execDir.endsWith('Contents/MacOS')) {
    return path.resolve(execDir, '../../..');
  }
  return execDir;
};

const getResourcesDir = () => {
  if (process.pkg) {
    const execDir = path.dirname(process.execPath);
    if (execDir.endsWith('Contents/MacOS')) {
      return path.resolve(execDir, '../Resources');
    }
    return getRuntimeBaseDir();
  }
  return getRuntimeBaseDir();
};

const getRuntimeDir = () => {
  if (process.pkg) return path.join(getResourcesDir(), RUNTIME_DIRNAME);
  const override = process.env.AIRTONE_DESKTOP_RUNTIME;
  if (override) return path.resolve(override);
  return path.resolve(process.cwd(), 'release', RUNTIME_DIRNAME);
};

const getDefaultWorkspaceRoot = () => {
  const platform = process.platform;
  const home = os.homedir();
  if (process.env.AIRTONE_WORKSPACE_ROOT) {
    return path.resolve(process.env.AIRTONE_WORKSPACE_ROOT);
  }
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', APP_NAME);
  }
  if (platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), APP_NAME);
  }
  return path.join(home, '.' + APP_NAME.toLowerCase().replace(/\s+/g, '-'));
};

const getWebDistDir = (runtimeDir) => path.join(runtimeDir, 'web');
const getApiDistDir = (runtimeDir) => path.join(runtimeDir, 'api');
const getBinDir = (runtimeDir) => path.join(runtimeDir, 'bin');
const getIrDir = (runtimeDir) => path.join(runtimeDir, 'ir');
const getModelDir = (runtimeDir) => path.join(runtimeDir, 'models');
const getBuiltinLyricsModelsDir = (runtimeDir) => path.join(runtimeDir, 'data', 'models', 'built-in');

const ensureDir = (p) => fs.mkdirSync(p, { recursive: true });

const readVersionInfo = (runtimeDir) => {
  try {
    const raw = fs.readFileSync(path.join(runtimeDir, 'version.json'), 'utf8');
    const data = JSON.parse(raw);
    return {
      version: typeof data?.version === 'string' ? data.version : '',
      buildDate: typeof data?.build_date === 'string' ? data.build_date : '',
    };
  } catch {
    return { version: '', buildDate: '' };
  }
};

const fileExists = (p) => {
  try {
    fs.accessSync(p, fs.constants.R_OK);
    return true;
  } catch {
    return false;
  }
};

const isPortAvailable = (host, port) =>
  new Promise((resolve) => {
    const tester = net
      .createServer()
      .once('error', () => resolve(false))
      .once('listening', () => tester.close(() => resolve(true)))
      .listen(port, host);
  });

const findPort = async (host, preferredPort) => {
  if (await isPortAvailable(host, preferredPort)) return preferredPort;
  for (let p = preferredPort + 1; p <= preferredPort + 50; p += 1) {
    if (await isPortAvailable(host, p)) return p;
  }
  return 0;
};

const openUrl = (url) => {
  if (process.platform === 'win32') {
    exec(`start "" "${url}"`, { shell: 'cmd.exe' });
    return;
  }
  if (process.platform === 'darwin') {
    exec(`open "${url}"`, { shell: '/bin/sh' });
    return;
  }
  exec(`xdg-open "${url}"`, { shell: '/bin/sh' });
};

const appendLog = (runtimeLogDir, text) => {
  try {
    ensureDir(runtimeLogDir);
    const logPath = path.join(runtimeLogDir, LOG_FILENAME);
    const line = `${new Date().toISOString()} ${text}\n`;
    fs.appendFileSync(logPath, line, 'utf8');
  } catch {}
};

const loadEnvFile = (envPath) => {
  try {
    if (!fileExists(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    raw
      .split(/\r?\n/g)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .forEach((line) => {
        const eqIndex = line.indexOf('=');
        if (eqIndex <= 0) return;
        const key = line.slice(0, eqIndex).trim();
        let value = line.slice(eqIndex + 1).trim();
        if (!key) return;
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'")) ||
          (value.startsWith('`') && value.endsWith('`'))
        ) {
          value = value.slice(1, -1);
        }
        if (process.env[key] !== undefined && String(process.env[key]).trim() !== '') return;
        process.env[key] = value;
      });
  } catch {}
};

const loadRuntimeEnvFiles = (baseDir) => {
  if (process.pkg) {
    loadEnvFile(path.join(baseDir, `${APP_NAME.toLowerCase().replace(/\s+/g, '-')}.env`));
    loadEnvFile(path.join(baseDir, '.env'));
    return;
  }
  loadEnvFile(path.resolve(process.cwd(), '.env'));
  loadEnvFile(path.resolve(process.cwd(), '.env.local'));
};

const parseArgs = () => {
  const args = process.argv.slice(2);
  const opts = { open: true, host: '127.0.0.1', port: 4000 };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--no-open') opts.open = false;
    else if (arg === '--host') opts.host = args[i + 1] || opts.host;
    else if (arg === '--port') opts.port = Number(args[i + 1] || opts.port);
  }

  if (Number.isNaN(opts.port) || opts.port <= 0) opts.port = 4000;
  return opts;
};

const resolveArchExeSuffix = () => (process.platform === 'win32' ? '.exe' : '');
const resolveBin = (runtimeDir, name) => {
  const binDir = getBinDir(runtimeDir);
  const full = path.join(binDir, name + resolveArchExeSuffix());
  if (fileExists(full)) return full;
  const fromPath = require(name + resolveArchExeSuffix());
  return fromPath;
};

const startApiServer = (runtimeDir, apiPort, workspaceRoot, logFn) =>
  new Promise((resolve, reject) => {
    const apiDist = getApiDistDir(runtimeDir);
    const mainJs = path.join(apiDist, 'main.js');
    if (!fileExists(mainJs)) {
      reject(new Error(`API main.js not found: ${mainJs}`));
      return;
    }
    const ffmpegBin = resolveBin(runtimeDir, 'ffmpeg');
    const ffprobeBin = resolveBin(runtimeDir, 'ffprobe');
    const modelPath = path.join(getModelDir(runtimeDir), 'htdemucs.onnx');
    const irDir = getIrDir(runtimeDir);
    const builtinLyricsDir = getBuiltinLyricsModelsDir(runtimeDir);
    const versionInfo = readVersionInfo(runtimeDir);

    const env = {
      ...process.env,
      PORT: String(apiPort),
      HOST: '127.0.0.1',
      CORS_ORIGIN: '*',
      AIRTONE_WORKSPACE_ROOT: workspaceRoot,
      BULLMQ_MODE: 'memory',
      NODE_ENV: 'production',
      AIRTONE_API_KEY: process.env.AIRTONE_API_KEY ?? '',
      AIRTONE_APP_VERSION: versionInfo.version || process.env.AIRTONE_APP_VERSION || '',
      AIRTONE_BUILD_DATE: versionInfo.buildDate || process.env.AIRTONE_BUILD_DATE || '',
      FFMPEG_PATH: ffmpegBin,
      FFPROBE_PATH: ffprobeBin,
    };

    if (fileExists(modelPath)) env.DEMUCS_MODEL_PATH = modelPath;
    if (fileExists(irDir)) env.AIRTONE_IR_DIR = irDir;
    if (fileExists(builtinLyricsDir)) env.AIRTONE_BUILTIN_MODELS_DIR = builtinLyricsDir;

    // 注入 onnxruntime 原生 DLL 目录到 PATH（仅 Windows 需要；mac 的 .dylib 由 dyld 按 @rpath 自动定位，无需 PATH）
    if (process.platform === 'win32') {
      const ortBinRoot = path.join(apiDist, 'node_modules', 'onnxruntime-node', 'bin');
      if (fileExists(ortBinRoot)) {
        try {
          for (const napi of fs.readdirSync(ortBinRoot)) {
            const archDir = path.join(ortBinRoot, napi, process.platform, process.arch);
            if (fileExists(path.join(archDir, 'onnxruntime_binding.node'))) {
              env.PATH = archDir + ';' + (env.PATH || '');
              break;
            }
          }
        } catch {}
      }
    }

    const nodeBin = process.pkg ? process.execPath : process.execPath;
    logFn(`[launcher] spawning API server: ${mainJs} on port=${apiPort}`);
    const child = spawn(nodeBin, [mainJs], {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let started = false;
    let stderrBuf = '';
    let stdoutBuf = '';

    const onStdout = (chunk) => {
      const text = String(chunk || '');
      stdoutBuf += text;
      if (process.stdout.isTTY) process.stdout.write(text);
      logFn('[api:stdout] ' + text.trim().split('\n').filter(Boolean).join('\n[api:stdout] '));
      if (!started && /(?:listening|Nest application successfully started|AirTone Studio API listening)/.test(stdoutBuf)) {
        started = true;
        resolve(child);
      }
    };
    const onStderr = (chunk) => {
      const text = String(chunk || '');
      stderrBuf += text;
      if (process.stderr.isTTY) process.stderr.write(text);
      logFn('[api:stderr] ' + text.trim().split('\n').filter(Boolean).join('\n[api:stderr] '));
    };

    child.stdout?.on('data', onStdout);
    child.stderr?.on('data', onStderr);

    child.on('error', (err) => {
      logFn(`[launcher] api child error: ${err?.stack || err}`);
      reject(err);
    });

    child.on('exit', (code, signal) => {
      logFn(`[launcher] api child exited code=${code} signal=${signal}`);
      if (!started) reject(new Error(`API exited prematurely code=${code} stderr=${stderrBuf.slice(0, 2000)}`));
    });

    setTimeout(() => {
      if (!started) {
        started = true;
        logFn('[launcher] API server start timeout (20s), assuming running');
        resolve(child);
      }
    }, 20000);
  });

const main = async () => {
  if (
    process.platform === 'darwin' &&
    process.pkg &&
    !process.env.LAUNCHED_IN_TERMINAL &&
    !process.stdout.isTTY
  ) {
    const { execSync } = require('child_process');
    const execPath = process.execPath;
    const shellCommand = `export LAUNCHED_IN_TERMINAL=1; "${execPath}"`;
    const escapedShellCommand = shellCommand.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const appleScript = `tell application "Terminal"
activate
do script "${escapedShellCommand}"
end tell`;

    try {
      execSync(`osascript -e '${appleScript}'`);
      process.exit(0);
    } catch (e) {}
  }

  const baseDir = getRuntimeBaseDir();
  loadRuntimeEnvFiles(baseDir);
  const opts = parseArgs();
  const runtimeDir = getRuntimeDir();
  const workspaceRoot = getDefaultWorkspaceRoot();
  ensureDir(workspaceRoot);

  const logFn = (text) => appendLog(workspaceRoot, text);

  const webDist = getWebDistDir(runtimeDir);
  const indexHtml = path.join(webDist, 'index.html');
  if (!fileExists(indexHtml)) {
    logFn(`fatal: web dist not found: ${indexHtml}`);
    process.stderr.write(
      `Web dist 不存在或不可读：${webDist}\n请先执行：pnpm run build && pnpm desktop:prepare-runtime\n`
    );
    process.exit(1);
  }

  const port = await findPort(opts.host, opts.port);
  if (!port) {
    logFn(`fatal: no available port near ${opts.host}:${opts.port}`);
    process.stderr.write('无法找到可用端口，请稍后重试。\n');
    process.exit(1);
  }

  const apiPort = await findPort('127.0.0.1', port + 1000);
  if (!apiPort) {
    logFn('fatal: no available internal api port');
    process.exit(1);
  }

  logFn(`starting launcher: host=${opts.host} port=${port} runtimeDir=${runtimeDir} workspaceRoot=${workspaceRoot}`);

  const app = express();
  app.disable('x-powered-by');

  const target = `http://127.0.0.1:${apiPort}`;
  const proxyOpts = {
    target,
    changeOrigin: true,
    ws: true,
    xfwd: true,
    logLevel: 'warn',
    onError: (err, req, res) => {
      logFn(`[proxy:error] ${err?.message || err} url=${req?.url}`);
      try {
        if (res && typeof res.status === 'function') {
          res.status(502).json({ error: 'API not ready', detail: String(err?.message || err) });
        } else if (res && typeof res.writeHead === 'function') {
          res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'API not ready', detail: String(err?.message || err) }));
        }
      } catch {}
    },
  };

  app.use(
    ['/api', '/static', '/uploads'],
    createProxyMiddleware({
      ...proxyOpts,
    })
  );

  app.use(
    '/socket.io',
    createProxyMiddleware({
      ...proxyOpts,
    })
  );

  app.use(
    ['/ws'],
    createProxyMiddleware({
      ...proxyOpts,
    })
  );

  app.use(
    express.static(webDist, {
      index: false,
      fallthrough: true,
    })
  );

  app.get(/.*/, (req, res) => {
    if (req.method !== 'GET') {
      res.status(405).end();
      return;
    }
    res.sendFile(indexHtml);
  });

  const apiChild = await startApiServer(runtimeDir, apiPort, workspaceRoot, logFn);
  logFn(`API server ready on internal port ${apiPort}`);

  const server = app.listen(port, opts.host);

  server.on('upgrade', (req, socket, head) => {
    const url = req.url || '/';
    if (url.startsWith('/socket.io') || url.startsWith('/ws')) {
      const proxyWs = require('http-proxy').createProxyServer({
        target: `ws://127.0.0.1:${apiPort}`,
        ws: true,
        changeOrigin: true,
      });
      proxyWs.ws(req, socket, head, (err) => {
        logFn(`[ws:error] ${err?.message || err}`);
        try { socket.destroy(); } catch {}
      });
    }
  });

  const openHost = ['127.0.0.1', '0.0.0.0', '::'].includes(opts.host) ? 'localhost' : opts.host;
  const url = `http://${openHost}:${port}/`;
  process.stdout.write(
    [
      `${APP_NAME} · 桌面版`,
      `产品官网：https://airtone.melosian.com`,
      ``,
      `重要提示：`,
      `- 本软件为单机离线版，所有数据处理均在本机完成`,
      `- 禁止转售、公开传播或对外提供访问入口`,
      ``,
      `macOS 提示：`,
      `- Intel Mac 请使用 x64 包；Apple Silicon 请使用 arm64 包`,
      `- 若提示"无法打开"，请尝试右键应用图标→打开（仅首次）`,
      `- 或执行：xattr -dr com.apple.quarantine "/Applications/${APP_NAME}.app"`,
      ``,
      `服务已启动：${url}`,
      `工作区目录：${workspaceRoot}`,
      `日志文件：${path.join(workspaceRoot, LOG_FILENAME)}`,
      ``,
    ].join('\n')
  );
  logFn(`launcher ready: ${url}`);
  if (opts.open) openUrl(url);

  const shutdown = () => {
    logFn('shutdown requested');
    try { server.close(() => {}); } catch {}
    try { apiChild?.kill?.('SIGTERM'); } catch {}
    setTimeout(() => process.exit(0), 500);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
};

main().catch((err) => {
  const text = err?.stack || String(err);
  process.stderr.write(`${text}\n`);
  try { appendLog(getDefaultWorkspaceRoot(), `fatal: ${text}`); } catch {}
  process.exit(1);
});
