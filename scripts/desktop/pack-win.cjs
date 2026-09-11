const fs = require('fs');
const path = require('path');
const { spawnSync, execSync } = require('child_process');

const PROJECT_ROOT = process.cwd();
const ICON_ICO = path.resolve(PROJECT_ROOT, 'apps', 'api', 'assets', 'icons', 'icon.ico');
const LAUNCHER_ENTRY = path.resolve(PROJECT_ROOT, 'scripts', 'desktop', 'launcher.cjs');
const RUNTIME_SRC = path.resolve(PROJECT_ROOT, 'release', 'runtime');
const RELEASE_DIR = path.resolve(PROJECT_ROOT, 'release');
const PKG_CACHE_DIR = path.join(RELEASE_DIR, 'pkg-cache');
const PACKAGE_JSON = path.resolve(PROJECT_ROOT, 'package.json');

const APP_NAME = 'AirTone Studio';
const COMPANY_NAME = 'AirTone Studio Team';
const WIN_DIR_NAME_BASE = 'AirTone-Studio-Win-x64';
const WIN_EXE_BASE = 'AirTone-Studio';

const ensureDir = (p) => fs.mkdirSync(p, { recursive: true });
ensureDir(RELEASE_DIR);
ensureDir(PKG_CACHE_DIR);

const sleep = (ms) => {
  const buf = new SharedArrayBuffer(4);
  const arr = new Int32Array(buf);
  Atomics.wait(arr, 0, 0, ms);
};

const rmWithRetry = (p, attempts = 20, delayMs = 150) => {
  for (let i = 0; i < attempts; i += 1) {
    try {
      if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
      return;
    } catch (e) {
      if (e && (e.code === 'EBUSY' || e.code === 'EPERM')) {
        sleep(delayMs);
        continue;
      }
      throw e;
    }
  }
  if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
};

const copyDir = (from, to) => {
  if (!fs.existsSync(from)) return;
  ensureDir(to);
  fs.cpSync(from, to, { recursive: true, dereference: true, force: true });
};

const runShell = (command, env, cwd) => {
  const r = spawnSync(command, { stdio: 'inherit', env, shell: true, cwd: cwd || PROJECT_ROOT });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status || 1);
};

const runCapture = (exe, args, env, cwd) => {
  const r = spawnSync(exe, args, { env, encoding: 'utf8', cwd: cwd || PROJECT_ROOT, maxBuffer: Infinity });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.error) throw r.error;
  return r;
};

const renameWithRetry = (from, to, attempts = 20, delayMs = 150) => {
  for (let i = 0; i < attempts; i += 1) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (e) {
      if (e && (e.code === 'EBUSY' || e.code === 'EPERM')) {
        sleep(delayMs);
        continue;
      }
      throw e;
    }
  }
  fs.renameSync(from, to);
};

const findPkgCacheVersionDir = (cacheRoot) => {
  const dirs = fs
    .readdirSync(cacheRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^v\d+/.test(d.name))
    .map((d) => d.name)
    .sort();
  return dirs.length ? path.join(cacheRoot, dirs[dirs.length - 1]) : '';
};

const findWinX64BaseBinary = (vDir) => {
  const names = fs.readdirSync(vDir).filter((n) => /^(fetched|built)-v.*-win-x64$/.test(n));
  if (!names.length) return { path: '', isFetched: false };
  const built = names.find((n) => n.startsWith('built-'));
  if (built) return { path: path.join(vDir, built), isFetched: false };
  const fetched = names.find((n) => n.startsWith('fetched-')) || names[0];
  return { path: path.join(vDir, fetched), isFetched: true };
};

const buildPkgExeWithRetry = ({ nodeExe, pkgBinJs, target, entry, env, baseName, stamp, finalOutBase }) => {
  const attempts = 12;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const outBase = path.join(RELEASE_DIR, `${baseName}.${stamp}.${attempt}`);
    const outExe = `${outBase}.exe`;
    rmWithRetry(outExe);
    const r = runCapture(nodeExe, [pkgBinJs, '-t', target, '-o', outBase, entry], env);
    if (r.status === 0 && fs.existsSync(outExe)) {
      const finalExe = `${finalOutBase}.exe`;
      rmWithRetry(finalExe);
      renameWithRetry(outExe, finalExe);
      return finalExe;
    }
    const msg = `${r.stdout || ''}\n${r.stderr || ''}`;
    if (/EBUSY|resource busy or locked|EPERM/i.test(msg)) {
      sleep(250 * (attempt + 1));
      continue;
    }
    process.exit(r.status || 1);
  }
  process.exit(2);
};

const getVersion = () => {
  try {
    const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON, 'utf8'));
    return String(pkg.version || '0.1.0');
  } catch {
    return '0.1.0';
  }
};

const getBuildDate = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
};

const main = async () => {
  const buildDate = getBuildDate();
  const baseVersion = getVersion();
  const fileVersion = `${baseVersion}.${buildDate}`;

  const runtimeDstDirName = `${WIN_DIR_NAME_BASE}-${buildDate}`;
  const runtimeDstDir = path.join(RELEASE_DIR, runtimeDstDirName);
  const zipFileName = `AirTone-Studio-${buildDate}-Windows-x64.zip`;

  process.stdout.write(`\n▶︎ 打包 Windows x64 (build=${buildDate} version=${baseVersion})\n`);

  if (!fs.existsSync(ICON_ICO)) {
    process.stderr.write(`ERROR: icon.ico 不存在：${ICON_ICO}\n`);
    process.exit(1);
  }
  if (!fs.existsSync(RUNTIME_SRC)) {
    process.stderr.write(`ERROR: runtime 目录不存在：${RUNTIME_SRC}\n请先执行：pnpm desktop:prepare-runtime --win\n`);
    process.exit(1);
  }

  ensureDir(runtimeDstDir);
  rmWithRetry(runtimeDstDir);
  ensureDir(runtimeDstDir);

  copyDir(RUNTIME_SRC, path.join(runtimeDstDir, 'runtime'));
  fs.copyFileSync(ICON_ICO, path.join(runtimeDstDir, 'icon.ico'));

  const env = { ...process.env, PKG_CACHE_PATH: PKG_CACHE_DIR };
  let pkgBinJs;
  try {
    pkgBinJs = require.resolve('@yao-pkg/pkg/lib-es5/bin.js');
  } catch (e) {
    process.stderr.write(
      `ERROR: 未找到 @yao-pkg/pkg，请先执行：\n  pnpm add -D -w @yao-pkg/pkg@6.6.0 rcedit@5.0.2\n`
    );
    process.exit(1);
  }
  process.stdout.write(`[pack-win] using pkg binary: ${pkgBinJs}\n`);

  let rcedit;
  try {
    const mod = await import('rcedit');
    rcedit = mod.rcedit;
    if (typeof rcedit !== 'function') {
      throw new Error('rcedit export is not a function');
    }
  } catch (e) {
    process.stderr.write(
      `ERROR: 未找到 rcedit，请先执行：\n  pnpm add -D -w @yao-pkg/pkg@6.6.0 rcedit@5.0.2\n(${e && e.message ? e.message : e})\n`
    );
    process.exit(1);
  }

  const stamp = `${Date.now()}-${process.pid}`;
  const prefetchOutBase = path.join(RELEASE_DIR, `_prefetch-${stamp}`);
  const finalOutBase = path.join(RELEASE_DIR, `${WIN_EXE_BASE}-${buildDate}`);

  process.stdout.write('  步骤 1/3：预编 pkg 触发基础二进制下载 …\n');
  buildPkgExeWithRetry({
    nodeExe: process.execPath,
    pkgBinJs,
    target: 'node20-win-x64',
    entry: LAUNCHER_ENTRY,
    env,
    baseName: '_prefetch',
    stamp,
    finalOutBase: prefetchOutBase,
  });

  const vDir = findPkgCacheVersionDir(PKG_CACHE_DIR);
  if (!vDir) throw new Error(`PKG cache 版本目录未找到：${PKG_CACHE_DIR}`);

  const base = findWinX64BaseBinary(vDir);
  if (!base.path) throw new Error(`未找到 win-x64 base binary：${vDir}`);

  process.stdout.write('  步骤 2/3：rcedit 注入图标 + 版本信息 …\n');
  await rcedit(base.path, {
    icon: ICON_ICO,
    'file-version': fileVersion,
    'product-version': fileVersion,
    'product-name': APP_NAME,
    'company-name': COMPANY_NAME,
    'file-description': APP_NAME,
    'version-string': {
      FileDescription: APP_NAME,
      ProductName: APP_NAME,
      CompanyName: COMPANY_NAME,
      LegalCopyright: `© ${new Date().getFullYear()} ${COMPANY_NAME}`,
    },
  });
  if (base.isFetched) {
    const builtPath = base.path.replace(/fetched-/, 'built-');
    if (!fs.existsSync(builtPath)) renameWithRetry(base.path, builtPath);
  }

  rmWithRetry(`${prefetchOutBase}.exe`);

  process.stdout.write('  步骤 3/3：正式编译 launcher + 压缩 zip …\n');
  const finalExe = buildPkgExeWithRetry({
    nodeExe: process.execPath,
    pkgBinJs,
    target: 'node20-win-x64',
    entry: LAUNCHER_ENTRY,
    env,
    baseName: WIN_EXE_BASE,
    stamp,
    finalOutBase,
  });

  fs.copyFileSync(finalExe, path.join(runtimeDstDir, `${WIN_EXE_BASE}.exe`));
  try { fs.chmodSync(path.join(runtimeDstDir, `${WIN_EXE_BASE}.exe`), 0o755); } catch {}
  rmWithRetry(finalExe);

  const zipPath = path.join(RELEASE_DIR, zipFileName);
  rmWithRetry(zipPath);

  if (process.platform === 'win32') {
    const ps = `Compress-Archive -Path "${runtimeDstDir}\\*" -DestinationPath "${zipPath}" -Force`;
    runShell(`powershell -NoProfile -Command "${ps}"`, env);
  } else {
    execSync(`zip -q -r "${zipFileName}" "${runtimeDstDirName}"`, { cwd: RELEASE_DIR, stdio: 'inherit' });
  }

  process.stdout.write(`✅ 完成：\n  应用目录  release/${runtimeDstDirName}\n  压缩包    release/${zipFileName}\n`);
};

main().catch((e) => {
  process.stderr.write(`${e?.stack || e}\n`);
  process.exit(1);
});
