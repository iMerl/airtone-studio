const fs = require('fs');
const path = require('path');
const { spawnSync, execSync } = require('child_process');

const PROJECT_ROOT = process.cwd();
const ICON_ICNS = path.resolve(PROJECT_ROOT, 'apps', 'api', 'assets', 'icons', 'icon.icns');
const LAUNCHER_ENTRY = path.resolve(PROJECT_ROOT, 'scripts', 'desktop', 'launcher.cjs');
const RUNTIME_SRC = path.resolve(PROJECT_ROOT, 'release', 'runtime');
const RELEASE_DIR = path.resolve(PROJECT_ROOT, 'release');
const PKG_CACHE_DIR = path.join(RELEASE_DIR, 'pkg-cache');
const PACKAGE_JSON = path.resolve(PROJECT_ROOT, 'package.json');

const APP_NAME = 'AirTone Studio';
const BUNDLE_ID = 'com.airtone.studio';
const MIN_MACOS_VERSION = '12.0';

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

const runShell = (command, env) => {
  const r = spawnSync(command, { stdio: 'inherit', env, shell: true, cwd: PROJECT_ROOT });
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

const buildPkgExeWithRetry = ({ nodeExe, pkgBinJs, target, entry, env, baseName, stamp, finalOutBase }) => {
  const attempts = 12;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const outBase = path.join(RELEASE_DIR, `${baseName}.${stamp}.${attempt}`);
    const outExe = outBase;
    rmWithRetry(outExe);
    const r = runCapture(nodeExe, [pkgBinJs, '-t', target, '-o', outBase, entry], env);
    if (r.status === 0 && fs.existsSync(outExe)) {
      renameWithRetry(outExe, finalOutBase);
      return finalOutBase;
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

const generateInfoPlist = (appName, bundleId, version) => {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleExecutable</key>
    <string>${appName}</string>
    <key>CFBundleIconFile</key>
    <string>app.icns</string>
    <key>CFBundleIdentifier</key>
    <string>${bundleId}</string>
    <key>CFBundleName</key>
    <string>${appName}</string>
    <key>CFBundlePackageType</key>
    <string>APPL</string>
    <key>CFBundleShortVersionString</key>
    <string>${version}</string>
    <key>CFBundleVersion</key>
    <string>${version}</string>
    <key>LSMinimumSystemVersion</key>
    <string>${MIN_MACOS_VERSION}</string>
    <key>NSHighResolutionCapable</key>
    <true/>
</dict>
</plist>`;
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

const packageForArch = async (arch, context) => {
  const { pkgBinJs, env, stamp, nodeExe } = context;
  const buildDate = getBuildDate();
  const baseVersion = getVersion();
  const plistVersion = `${baseVersion}+${buildDate}`;

  const archLabel = arch === 'arm64' ? 'AppleSilicon-arm64' : 'Intel-x64';
  const appDirName = `${APP_NAME}-${archLabel}-${buildDate}.app`;
  const appDirPath = path.join(RELEASE_DIR, appDirName);
  const contentsDir = path.join(appDirPath, 'Contents');
  const macOsDir = path.join(contentsDir, 'MacOS');
  const resourcesDir = path.join(contentsDir, 'Resources');
  const appRuntimeDir = path.join(resourcesDir, 'runtime');

  process.stdout.write(`\n▶︎ 打包 macOS ${archLabel} (${arch}) …\n`);

  rmWithRetry(appDirPath);
  ensureDir(macOsDir);
  ensureDir(resourcesDir);

  if (!fs.existsSync(ICON_ICNS)) {
    process.stderr.write(`ERROR: icon.icns 不存在：${ICON_ICNS}\n`);
    process.exit(1);
  }
  fs.copyFileSync(ICON_ICNS, path.join(resourcesDir, 'app.icns'));

  fs.writeFileSync(
    path.join(contentsDir, 'Info.plist'),
    generateInfoPlist(APP_NAME, BUNDLE_ID, plistVersion),
    'utf8'
  );

  if (!fs.existsSync(RUNTIME_SRC)) {
    process.stderr.write(`ERROR: runtime 目录不存在：${RUNTIME_SRC}\n请先执行：pnpm desktop:prepare-runtime\n`);
    process.exit(1);
  }
  copyDir(RUNTIME_SRC, appRuntimeDir);

  const target = `node20-macos-${arch}`;
  const outBaseName = `airtone-studio-mac-${arch}`;
  const finalOutBase = path.join(RELEASE_DIR, outBaseName);

  const binPath = buildPkgExeWithRetry({
    nodeExe,
    pkgBinJs,
    target,
    entry: LAUNCHER_ENTRY,
    env,
    baseName: outBaseName,
    stamp,
    finalOutBase,
  });

  const finalBinPath = path.join(macOsDir, APP_NAME);
  renameWithRetry(binPath, finalBinPath);
  fs.chmodSync(finalBinPath, 0o755);

  try {
    execSync(`codesign --force --deep --sign - "${appDirName}"`, { cwd: RELEASE_DIR, stdio: 'inherit' });
  } catch (e) {
    process.stderr.write(`  ‼ codesign 失败（可忽略）：${e?.message || e}\n`);
  }

  const zipFileName = `AirTone-Studio-${buildDate}-macOS-${archLabel}.zip`;
  const zipFilePath = path.join(RELEASE_DIR, zipFileName);
  rmWithRetry(zipFilePath);

  process.stdout.write(`  └─ 压缩 ${appDirName} → ${zipFileName} …\n`);
  execSync(`zip -q -r "${zipFileName}" "${appDirName}"`, { cwd: RELEASE_DIR, stdio: 'inherit' });

  process.stdout.write(`✅ 完成：release/${zipFileName}\n`);
  process.stdout.write(`   保留：release/${appDirName}\n`);
  process.stdout.write(`   提示：Intel Mac 请使用 Intel-x64 包；Apple Silicon 请使用 AppleSilicon-arm64 包。\n`);
};

const main = async () => {
  const env = { ...process.env, PKG_CACHE_PATH: PKG_CACHE_DIR };
  // 修复：@yao-pkg/pkg 内嵌需要从源码重编 Node 20 时，Xcode CLT 默认找不到 C++ 标准头 (cstring/climits)
  // → 通过 SDKROOT / CPLUS_INCLUDE_PATH / CXXFLAGS 注入 Mac SDK 路径
  if (process.platform === 'darwin') {
    let sdkroot = process.env.SDKROOT || '';
    if (!sdkroot) {
      try {
        const r = spawnSync('xcrun', ['--sdk', 'macosx', '--show-sdk-path'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        if (r.status === 0 && r.stdout) sdkroot = r.stdout.trim();
      } catch (_) {}
    }
    if (sdkroot) {
      env.SDKROOT = sdkroot;
      env.CPLUS_INCLUDE_PATH = `${sdkroot}/usr/include/c++/v1:${sdkroot}/usr/include` + (env.CPLUS_INCLUDE_PATH ? `:${env.CPLUS_INCLUDE_PATH}` : '');
      env.CXXFLAGS = `-isysroot ${sdkroot} -I${sdkroot}/usr/include/c++/v1` + (env.CXXFLAGS ? ` ${env.CXXFLAGS}` : '');
      env.CFLAGS = `-isysroot ${sdkroot}` + (env.CFLAGS ? ` ${env.CFLAGS}` : '');
      env.LDFLAGS = `-isysroot ${sdkroot}` + (env.LDFLAGS ? ` ${env.LDFLAGS}` : '');
      process.stdout.write(`[pack-mac] injected Xcode SDKROOT=${sdkroot} (fix pkg rebuild node missing cstring)\n`);
    }
  }
  let pkgBinJs;
  try {
    pkgBinJs = require.resolve('@yao-pkg/pkg/lib-es5/bin.js');
  } catch (e) {
    process.stderr.write(
      `ERROR: 未找到 @yao-pkg/pkg，请先执行：\n  pnpm add -D -w @yao-pkg/pkg@6.6.0\n`
    );
    process.exit(1);
  }
  process.stdout.write(`[pack-mac] using pkg binary: ${pkgBinJs}\n`);

  // 根据 arch 参数准备对应架构的 runtime（ffmpeg/onnxruntime 需与目标架构一致）
  const archFlag = process.argv.includes('--x64') ? '--x64'
    : process.argv.includes('--arm64') ? '--arm64'
    : '';
  const prepareRuntime = path.join(PROJECT_ROOT, 'scripts', 'desktop', 'prepare-runtime.cjs');
  process.stdout.write(`[pack-mac] 准备 runtime (${archFlag || '当前架构'}) …\n`);
  runShell(`node "${prepareRuntime}" ${archFlag}`, env);

  const stamp = `${Date.now()}-${process.pid}`;
  const context = {
    pkgBinJs,
    env,
    stamp,
    nodeExe: process.execPath,
  };

  if (process.argv.includes('--arm64')) {
    await packageForArch('arm64', context);
  } else if (process.argv.includes('--x64')) {
    await packageForArch('x64', context);
  } else {
    await packageForArch('arm64', context);
    await packageForArch('x64', context);
  }
};

main().catch((e) => {
  process.stderr.write(`${e?.stack || e}\n`);
  process.exit(1);
});
