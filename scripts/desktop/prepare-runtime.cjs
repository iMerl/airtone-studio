const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const PROJECT_ROOT = process.cwd();
const API_DIST = path.resolve(PROJECT_ROOT, 'apps', 'api', 'dist');
const API_ASSETS_DIR = path.resolve(PROJECT_ROOT, 'apps', 'api', 'assets');
const WEB_DIST = path.resolve(PROJECT_ROOT, 'apps', 'web', 'dist');
const VENDOR_DIR = path.resolve(PROJECT_ROOT, 'scripts', 'desktop', 'vendor');
const RELEASE_DIR = path.resolve(PROJECT_ROOT, 'release');
const RUNTIME_DIR = path.join(RELEASE_DIR, 'runtime');

const ensureDir = (p) => fs.mkdirSync(p, { recursive: true });
const fileExists = (p) => {
  try {
    fs.accessSync(p, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
};
const isExecutable = (p) => {
  try { fs.accessSync(p, fs.constants.R_OK | fs.constants.X_OK); return true; } catch { return false; }
};

const copyDir = (from, to) => {
  if (!fileExists(from)) return;
  ensureDir(to);
  fs.cpSync(from, to, { recursive: true, dereference: true, errorOnExist: false, force: true });
};

const copyFile = (from, to) => {
  if (!fileExists(from)) return false;
  ensureDir(path.dirname(to));
  fs.copyFileSync(from, to);
  return true;
};

const rmDir = (p) => {
  if (fileExists(p)) fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
};

const findInPath = (name) => {
  const paths = new Set();
  if (process.env.PATH) {
    for (const part of process.env.PATH.split(path.delimiter)) {
      if (part) paths.add(part);
    }
  }
  for (const extra of [
    '/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin', '/opt/bin',
    path.join(os.homedir(), '.local/bin'), path.join(os.homedir(), 'bin'),
  ]) paths.add(extra);
  for (const d of paths) {
    const full = path.join(d, name);
    if (fileExists(full) && isExecutable(full)) return full;
  }
  return '';
};

const findProjectModelCandidates = () => ([
  path.resolve(PROJECT_ROOT, 'apps', 'api', 'model', 'htdemucs.onnx'),
  path.resolve(PROJECT_ROOT, 'apps', 'api', 'assets', 'models', 'htdemucs.onnx'),
  path.resolve(PROJECT_ROOT, 'apps', 'api', 'dist', 'model', 'htdemucs.onnx'),
  path.resolve(PROJECT_ROOT, 'model', 'htdemucs.onnx'),
  path.resolve(PROJECT_ROOT, 'models', 'htdemucs.onnx'),
  path.join(os.homedir(), '.airtone', 'htdemucs.onnx'),
  path.join(os.homedir(), '.airtone-studio', 'htdemucs.onnx'),
  path.join(os.homedir(), 'Downloads', 'htdemucs.onnx'),
  path.join(os.homedir(), 'Desktop', 'htdemucs.onnx'),
]);

const getNccBin = () => {
  const candidates = [
    path.resolve(PROJECT_ROOT, 'node_modules', '.pnpm', '@vercel+ncc@0.38.4', 'node_modules', '@vercel', 'ncc', 'dist', 'ncc', 'cli.js'),
  ];
  for (const p of candidates) if (fileExists(p)) return p;
  try { return require.resolve('@vercel/ncc/dist/ncc/cli.js', { paths: [PROJECT_ROOT] }); }
  catch (e) { return ''; }
};

// 语义版本降序比较（用于 pnpm store 里同包多版本时选最高版本，避免字母序选中旧版本）
const semverCompareDesc = (a, b) => {
  const parse = (s) => {
    const v = String(s).split('@').pop()?.split('_')[0] ?? '';
    return v.split('.').map((n) => parseInt(n, 10) || 0);
  };
  const pa = parse(a), pb = parse(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
};

const resolvePkgDir = (pkgName) => {
  const cands = [
    path.join(PROJECT_ROOT, 'apps', 'api'),
    path.join(PROJECT_ROOT, 'apps', 'web'),
    PROJECT_ROOT,
  ];
  for (const from of cands) {
    try {
      const p = require.resolve(`${pkgName}/package.json`, { paths: [from] });
      return path.dirname(p);
    } catch (e) {}
  }
  // pnpm virtual store fallback: <name>@<ver> dir in PROJECT_ROOT/node_modules/.pnpm
  const pnpmStore = path.join(PROJECT_ROOT, 'node_modules', '.pnpm');
  if (fs.existsSync(pnpmStore)) {
    const dirs = fs.readdirSync(pnpmStore).filter((d) => {
      if (pkgName.includes('/')) {
        const [scope, name] = pkgName.split('/');
        return d.startsWith(`${scope}+${name}@`);
      }
      return d.startsWith(`${pkgName}@`);
    });
    // 同包多版本时按语义版本降序，选最高版本（避免字母序选中旧版本导致 onnxruntime-common 等依赖不匹配）
    dirs.sort((a, b) => semverCompareDesc(a, b));
    for (const d of dirs) {
      let entry;
      if (pkgName.includes('/')) {
        const [scope, name] = pkgName.split('/');
        entry = path.join(pnpmStore, d, 'node_modules', scope, name);
      } else {
        entry = path.join(pnpmStore, d, 'node_modules', pkgName);
      }
      if (fileExists(path.join(entry, 'package.json'))) return entry;
    }
  }
  return '';
};

const bundleApiDistWithNcc = (apiDist, dstApiDir) => {
  const entry = path.join(apiDist, 'main.js');
  if (!fileExists(entry)) {
    process.stderr.write(`[fatal] apps/api/dist/main.js 不存在：${entry}\n`);
    process.exit(1);
  }
  const nccBin = getNccBin();
  if (!nccBin) {
    process.stderr.write(`[fatal] @vercel/ncc 未安装，请先：pnpm add -D -w @vercel/ncc@^0.38\n`);
    process.exit(1);
  }
  // 防止 ncc 把 entry 同目录里的 build/Release/*.node 当静态资源打进 bundle（任何原生 .node 落入 dist 都会触发）
  // 造成 main.js 注入 dynamic require("build/Release/*.node") → ABI 崩
  const badDir = path.join(apiDist, 'build');
  if (fileExists(badDir)) {
    rmDir(badDir);
    process.stdout.write(`[prepare-runtime] cleanup ${badDir} (ncc asset)\n`);
  }
  // 每次 bundle 前先清空 dstApiDir，防止前一次 build 残留（例如任何原生 .node build/Release/ 产物）
  // 被 ncc 当作 asset 拷进 snapshot + 在 main.js 里注入 dynamic require → 重启 ABI 崩
  rmDir(dstApiDir);
  ensureDir(dstApiDir);
  const args = [
    nccBin, 'build', entry,
    '-o', dstApiDir,
    '--minify',
    '--no-cache',
    '-e', 'sql.js',
    '-e', 'onnxruntime-node',
    '-e', 'onnxruntime-common',
    '-e', 'sharp',
  ];
  process.stdout.write(`[prepare-runtime] ncc bundle → ${dstApiDir} (已清理 apiDist/build + dstApiDir 旧目录)\n`);
  const r = spawnSync(process.execPath, args, {
    cwd: PROJECT_ROOT,
    stdio: ['ignore', 'inherit', 'inherit'],
    encoding: 'utf8',
    maxBuffer: Infinity,
  });
  if (r.status !== 0) {
    process.stderr.write(`[fatal] ncc 失败 exit=${r.status || r.signal || 'unknown'}\n`);
    process.exit(r.status || 2);
  }
  const idx = path.join(dstApiDir, 'index.js');
  const main = path.join(dstApiDir, 'main.js');
  if (fileExists(idx)) {
    if (fileExists(main)) fs.unlinkSync(main);
    fs.renameSync(idx, main);
    process.stdout.write(`[prepare-runtime] ncc ok → ${main} (${Math.round(fs.statSync(main).size / 1024)}KB)\n`);
  } else if (!fileExists(main)) {
    process.stderr.write(`[fatal] ncc 未产出 index.js / main.js: ${dstApiDir}\n`);
    process.exit(1);
  }
  // 确保 external 原生包完整复制到 runtime/api/node_modules/
  const dstNm = path.join(dstApiDir, 'node_modules');
  ensureDir(dstNm);
  const externals = [
    { name: 'sql.js' },
    { name: 'onnxruntime-node' },
    { name: 'onnxruntime-common' },
    { name: 'sharp' },
  ];
  for (const { name } of externals) {
    let src = resolvePkgDir(name);
    // onnxruntime-common 是 onnxruntime-node 的传递依赖，必须与其版本匹配：从 onnxruntime-node 的同级 node_modules 解析，避免 fallback 选到残留的其他版本
    if (name === 'onnxruntime-common') {
      const ortNodeDir = resolvePkgDir('onnxruntime-node');
      const nested = ortNodeDir ? path.join(path.dirname(ortNodeDir), 'onnxruntime-common') : '';
      if (nested && fileExists(path.join(nested, 'package.json'))) {
        // pnpm 下 onnxruntime-common 是 symlink，cpSync 需要真实目录，先解析 symlink
        try { src = fs.realpathSync(nested); } catch { src = nested; }
      }
    }
    if (!src) {
      process.stderr.write(`[warn] external package 找不到真实目录：${name}（启动可能报 MODULE_NOT_FOUND）\n`);
      continue;
    }
    const dst = path.join(dstNm, name);
    rmDir(dst);
    copyDir(src, dst);
    process.stdout.write(`[prepare-runtime] external copied: ${name} ← ${src}\n`);
  }
  // 额外：对每个已复制的外部包，再深度解析其 package.json dependencies，把缺失的子 dep 也一并复制（1 层）
  const seen = new Set(externals.map(e => e.name));
  const queue = externals.map(e => e.name);
  while (queue.length) {
    const cur = queue.shift();
    const curDir = path.join(dstNm, cur);
    const curPkg = path.join(curDir, 'package.json');
    if (!fileExists(curPkg)) continue;
    let deps = {};
    try { deps = JSON.parse(fs.readFileSync(curPkg, 'utf8')).dependencies || {}; } catch(e) {}
    for (const dep of Object.keys(deps)) {
      if (seen.has(dep)) continue;
      seen.add(dep);
      const need = path.join(dstNm, dep, 'package.json');
      if (fileExists(need)) continue;
      const src = resolvePkgDir(dep);
      if (!src) continue;
      const dst = path.join(dstNm, dep);
      rmDir(dst);
      copyDir(src, dst);
      process.stdout.write(`[prepare-runtime] sub-dep copied: ${cur} → ${dep} ← ${src}\n`);
      queue.push(dep);
    }
  }
  // sql-wasm.wasm 复制到 dstApiDir（与 main.js 同目录），main.ts bootstrapSqljs 会按 __dirname 优先找
  const sqlPkgDir = resolvePkgDir('sql.js');
  if (sqlPkgDir) {
    const wasmSrc = path.join(sqlPkgDir, 'dist', 'sql-wasm.wasm');
    const wasmDst = path.join(dstApiDir, 'sql-wasm.wasm');
    copyFile(wasmSrc, wasmDst);
    if (fileExists(wasmDst)) process.stdout.write(`[prepare-runtime] sql-wasm.wasm copied → ${wasmDst} (${Math.round(fs.statSync(wasmDst).size/1024)}KB)\n`);
    else process.stderr.write(`[warn] sql-wasm.wasm 复制失败（启动会崩）: ${wasmSrc}\n`);
  }
};

const copyNativeModules = (to) => {
  const packages = ['onnxruntime-node', 'onnxruntime-common', 'sql.js'];
  const dstNm = path.join(to, 'node_modules');
  ensureDir(dstNm);
  for (const name of packages) {
    if (fileExists(path.join(dstNm, name, 'package.json'))) continue;
    const src = resolvePkgDir(name);
    if (!src) continue;
    const dst = path.join(dstNm, name);
    rmDir(dst);
    copyDir(src, dst);
  }
};

// 跨平台递归查找原生文件（.node / .dll）。Windows 无 Unix find，不能依赖 spawnSync('find')
const findNativeFiles = (dir, maxDepth = 5) => {
  const out = [];
  const walk = (d, depth) => {
    if (depth > maxDepth || !fileExists(d)) return;
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (e.isFile() && /\.(node|dll|dylib|so)$/i.test(e.name)) out.push(full);
    }
  };
  walk(dir, 0);
  return out;
};

const rebuildNativeModules = (dstApiDir, arch) => {
  const nativePackages = [
    { name: 'onnxruntime-node', releaseNode: '', strategy: 'napi-prebuilt' },
  ];
  const dstNm = path.join(dstApiDir, 'node_modules');
  ensureDir(dstNm);
  const targetArch = arch.endsWith('x64') ? 'x64' : (arch.endsWith('arm64') ? 'arm64' : process.arch);
  process.stdout.write(`[prepare-runtime] copy native prebuilt → arch=${targetArch} (sql.js 零原生，不需要 rebuild)\n`);

  for (const pkg of nativePackages) {
    const srcDir = resolvePkgDir(pkg.name);
    const dstDir = path.join(dstNm, pkg.name);
    if (!srcDir || !fileExists(path.join(dstDir, 'package.json'))) {
      process.stdout.write(`[prepare-runtime]    skip ${pkg.name}: src/dst 缺失\n`);
      continue;
    }
    if (pkg.strategy === 'napi-prebuilt') {
      try {
        const files = findNativeFiles(srcDir);
        files.forEach((src) => {
          const rel = path.relative(srcDir, src);
          const dst = path.join(dstDir, rel);
          ensureDir(path.dirname(dst));
          copyFile(src, dst);
          try { fs.chmodSync(dst, 0o755); } catch {}
        });
        process.stdout.write(`[prepare-runtime]    ✅ ${pkg.name} copy NAPI prebuilt ok (bin/napi-v6/<platform>/<arch>)\n`);
      } catch (e) {
        process.stdout.write(`[prepare-runtime]    ⚠️  ${pkg.name} copy failed: ${(e && e.message) || e}\n`);
      }
      continue;
    }
  }
};

const copyFfmpegWithFallback = (vendorDir, binName, runtimeBinDir, arch) => {
  const to = path.join(runtimeBinDir, binName);
  const from = path.join(vendorDir, binName);
  if (fileExists(from)) {
    copyFile(from, to);
    try { fs.chmodSync(to, 0o755); } catch {}
    process.stdout.write(`[prepare-runtime] copied bin: ${binName} (${arch}) [from vendor]\n`);
    return true;
  }
  if (process.platform !== 'win32') {
    const sysPath = findInPath(binName);
    if (sysPath) {
      process.stdout.write(`[prepare-runtime] vendor 缺 ${binName}，从系统 PATH 回退复制：${sysPath}\n`);
      copyFile(sysPath, to);
      try { fs.chmodSync(to, 0o755); } catch {}
      return true;
    }
  }
  process.stderr.write(`[warn] ffmpeg 二进制缺失（vendor + 系统 PATH 均找不到）：${from}\n`);
  return false;
};

const copyModelWithFallback = (runtimeModelsDir) => {
  const vendorFrom = path.join(VENDOR_DIR, 'model', 'htdemucs.onnx');
  const to = path.join(runtimeModelsDir, 'htdemucs.onnx');
  if (fileExists(vendorFrom)) {
    copyFile(vendorFrom, to);
    process.stdout.write('[prepare-runtime] copied model: htdemucs.onnx [from vendor/model]\n');
    return true;
  }
  for (const cand of findProjectModelCandidates()) {
    if (fileExists(cand)) {
      process.stdout.write(`[prepare-runtime] vendor 缺 htdemucs.onnx，从项目默认目录回退复制：${cand}\n`);
      copyFile(cand, to);
      return true;
    }
  }
  process.stderr.write('[warn] htdemucs.onnx 模型缺失（vendor + 项目默认目录均找不到）\n');
  return false;
};

const findLyricsBuiltinCandidates = (model) => {
  const repo = `Xenova--whisper-${model}`;
  const bare = `whisper-${model}`;
  const bases = [
    path.resolve(PROJECT_ROOT, 'data', 'models', 'built-in'),
    path.resolve(PROJECT_ROOT, 'apps', 'api', 'assets', 'models', 'built-in'),
    path.resolve(PROJECT_ROOT, 'scripts', 'desktop', 'vendor', 'lyrics-models'),
    path.join(os.homedir(), '.airtone-studio', 'models', 'built-in'),
  ];
  const out = [];
  for (const b of bases) { out.push(path.join(b, repo)); out.push(path.join(b, bare)); }
  return out;
};
const LYRICS_BUILTIN = ['tiny', 'base'];
const LYRICS_HF_REQUIRED_MIN = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'special_tokens_map.json',
  'preprocessor_config.json',
  'generation_config.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
];
const copyLyricsBuiltinModels = (runtimeDir) => {
  const dstRoot = path.join(runtimeDir, 'data', 'models', 'built-in');
  ensureDir(dstRoot);
  let copied = 0, missing = [];
  for (const model of LYRICS_BUILTIN) {
    const repo = `Xenova--whisper-${model}`;
    const dst = path.join(dstRoot, repo);
    if (LYRICS_HF_REQUIRED_MIN.every(f => fileExists(path.join(dst, f)))) {
      process.stdout.write(`[prepare-runtime] lyrics built-in ${model}: 已存在，跳过\n`);
      copied++;
      continue;
    }
    let found = null;
    for (const cand of findLyricsBuiltinCandidates(model)) {
      const ok = LYRICS_HF_REQUIRED_MIN.every(f => fileExists(path.join(cand, f)));
      if (ok) { found = cand; break; }
    }
    if (found) {
      rmDir(dst);
      copyDir(found, dst);
      process.stdout.write(`[prepare-runtime] copied lyrics built-in: Xenova--whisper-${model} ← ${found}\n`);
      copied++;
    } else {
      missing.push(model);
      process.stderr.write(
        `[warn] lyrics built-in ${model}: 未找到源目录（需要 Xenova--whisper-${model}/ 或 whisper-${model}/ 含 ` +
        `config.json / tokenizer.json / preprocessor_config.json / onnx/encoder_model_quantized.onnx / onnx/decoder_model_merged_quantized.onnx）\n`
      );
    }
  }
  return { copied, missing };
};

const detectArch = (argv) => {
  if (argv.includes('--win')) return 'win-x64';
  if (argv.includes('--x64')) return 'mac-x64';
  if (argv.includes('--arm64')) return 'mac-arm64';
  return process.arch === 'arm64' ? 'mac-arm64' : 'mac-x64';
};

const writeVersionManifest = (runtimeDir, arch) => {
  let version = '0.0.0';
  try {
    version = String(JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8')).version || version);
  } catch {}
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const buildDate = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const payload = { version, build_date: buildDate, arch };
  fs.writeFileSync(path.join(runtimeDir, 'version.json'), JSON.stringify(payload, null, 2), 'utf8');
  process.stdout.write(`[prepare-runtime] version.json 写入：version=${version} build=${buildDate} arch=${arch}\n`);
};

const main = () => {
  const arch = detectArch(process.argv);
  process.stdout.write(`[prepare-runtime] target arch=${arch}\n`);

  if (!fileExists(API_DIST)) {
    process.stderr.write(`API dist 不存在：${API_DIST}\n请先执行：pnpm run build\n`);
    process.exit(1);
  }
  if (!fileExists(WEB_DIST)) {
    process.stderr.write(`Web dist 不存在：${WEB_DIST}\n请先执行：pnpm run build\n`);
    process.exit(1);
  }

  ensureDir(RELEASE_DIR);
  rmDir(RUNTIME_DIR);
  ensureDir(RUNTIME_DIR);

  bundleApiDistWithNcc(API_DIST, path.join(RUNTIME_DIR, 'api'));
  copyDir(WEB_DIST, path.join(RUNTIME_DIR, 'web'));
  copyDir(path.join(API_ASSETS_DIR, 'ir'), path.join(RUNTIME_DIR, 'ir'));

  copyNativeModules(path.join(RUNTIME_DIR, 'api'));
  rebuildNativeModules(path.join(RUNTIME_DIR, 'api'), arch);

  ensureDir(path.join(RUNTIME_DIR, 'bin'));
  ensureDir(path.join(RUNTIME_DIR, 'models'));

  if (arch.startsWith('mac')) {
    const ffmpegVendor = arch === 'mac-arm64'
      ? path.join(VENDOR_DIR, 'ffmpeg-mac-arm64')
      : path.join(VENDOR_DIR, 'ffmpeg-mac-x64');
    copyFfmpegWithFallback(ffmpegVendor, 'ffmpeg', path.join(RUNTIME_DIR, 'bin'), arch);
    copyFfmpegWithFallback(ffmpegVendor, 'ffprobe', path.join(RUNTIME_DIR, 'bin'), arch);
  } else if (arch === 'win-x64') {
    const ffmpegVendor = path.join(VENDOR_DIR, 'ffmpeg-win-x64');
    copyFfmpegWithFallback(ffmpegVendor, 'ffmpeg.exe', path.join(RUNTIME_DIR, 'bin'), arch);
    copyFfmpegWithFallback(ffmpegVendor, 'ffprobe.exe', path.join(RUNTIME_DIR, 'bin'), arch);
  }

  copyModelWithFallback(path.join(RUNTIME_DIR, 'models'));
  writeVersionManifest(RUNTIME_DIR, arch);
  const lyricsRes = copyLyricsBuiltinModels(RUNTIME_DIR);
  if (lyricsRes.missing.length > 0) {
    process.stderr.write(`[prepare-runtime] ⚠️  lyrics built-in 缺失: ${lyricsRes.missing.join(", ")}（首次安装后可由 Settings 页面引导下载，不影响启动）\n`);
  }

  process.stdout.write(`[prepare-runtime] 完成 → ${RUNTIME_DIR}\n`);
  if (process.argv.includes('--verbose') || process.argv.includes('-v')) {
    try {
      const lines = spawnSync('find', [RUNTIME_DIR, '-maxdepth', '3', '-type', 'f'], { encoding: 'utf8' });
      process.stdout.write(`\n--- 运行时目录结构（前 50 行） ---\n${(lines.stdout || '').split('\n').slice(0, 50).join('\n')}\n`);
    } catch {}
  }
};

main();
