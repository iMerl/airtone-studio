const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const PROJECT_ROOT = process.cwd();
const VENDOR_DIR = path.resolve(PROJECT_ROOT, 'scripts', 'desktop', 'vendor');

const ensureDir = (p) => fs.mkdirSync(p, { recursive: true });
const fileExists = (p) => {
  try { fs.accessSync(p, fs.constants.R_OK); return true; } catch { return false; }
};
const isExecutable = (p) => {
  try { fs.accessSync(p, fs.constants.R_OK | fs.constants.X_OK); return true; } catch { return false; }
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
    path.join(os.homedir(), 'Applications', 'ffmpeg', 'bin'),
  ]) paths.add(extra);
  for (const d of paths) {
    const full = path.join(d, name);
    if (fileExists(full)) return full;
  }
  return '';
};

const findProjectModelCandidates = () => {
  const cands = [
    path.resolve(PROJECT_ROOT, 'apps', 'api', 'model', 'htdemucs.onnx'),
    path.resolve(PROJECT_ROOT, 'apps', 'api', 'assets', 'models', 'htdemucs.onnx'),
    path.resolve(PROJECT_ROOT, 'apps', 'api', 'dist', 'model', 'htdemucs.onnx'),
    path.resolve(PROJECT_ROOT, 'model', 'htdemucs.onnx'),
    path.resolve(PROJECT_ROOT, 'models', 'htdemucs.onnx'),
    path.resolve(PROJECT_ROOT, 'release', 'runtime', 'models', 'htdemucs.onnx'),
    path.join(os.homedir(), '.airtone', 'htdemucs.onnx'),
    path.join(os.homedir(), '.airtone-studio', 'htdemucs.onnx'),
    path.join(os.homedir(), 'Downloads', 'htdemucs.onnx'),
    path.join(os.homedir(), 'Desktop', 'htdemucs.onnx'),
  ];
  return cands;
};

const detectMacArch = () => {
  if (process.arch === 'arm64') return 'arm64';
  if (process.arch === 'x64') return 'x64';
  try {
    const uname = spawnSync('uname', ['-m'], { encoding: 'utf8' });
    const output = (uname.stdout || '').trim();
    if (output.includes('arm64')) return 'arm64';
  } catch {}
  return process.arch === 'arm64' ? 'arm64' : 'x64';
};

const copyFileWithPerm = (from, to, mode) => {
  ensureDir(path.dirname(to));
  fs.copyFileSync(from, to);
  try { if (mode) fs.chmodSync(to, mode); } catch {}
};

const checkAlreadyPresent = (target, fromWhich) => {
  if (fileExists(target)) {
    process.stdout.write(`✅ 已存在：${path.relative(PROJECT_ROOT, target)}\n`);
    process.stdout.write(`   来源：${fromWhich}（跳过）\n`);
    return true;
  }
  return false;
};

const bootstrapMac = (arch) => {
  const vendorSub = path.join(VENDOR_DIR, `ffmpeg-mac-${arch}`);
  ensureDir(vendorSub);
  process.stdout.write(`\n◆ 配置 macOS ${arch} vendor ffmpeg/ffprobe\n`);

  const pairs = [
    { bin: 'ffmpeg', desc: 'ffmpeg 转码器' },
    { bin: 'ffprobe', desc: 'ffprobe 探测器' },
  ];
  let anyCopied = false;
  for (const { bin, desc } of pairs) {
    const target = path.join(vendorSub, bin);
    if (checkAlreadyPresent(target, `vendor/ffmpeg-mac-${arch}`)) continue;

    const sysPath = findInPath(bin);
    if (!sysPath) {
      process.stderr.write(`⚠️  未在系统 PATH 找到 ${bin}（${desc}）\n`);
      process.stderr.write(`   请先安装：brew install ffmpeg ，或手动下载放到 ${path.relative(PROJECT_ROOT, target)}\n`);
      continue;
    }
    if (!isExecutable(sysPath)) {
      process.stderr.write(`⚠️  ${bin} 找到但不可执行：${sysPath}\n`);
      continue;
    }
    copyFileWithPerm(sysPath, target, 0o755);
    anyCopied = true;
    process.stdout.write(`✅ 复制 ${bin} ${desc}：${sysPath} → ${path.relative(PROJECT_ROOT, target)}\n`);
    try {
      const v = spawnSync(target, ['-version'], { encoding: 'utf8' });
      const first = (v.stdout || '').split('\n')[0]?.trim() || '';
      if (first) process.stdout.write(`   版本：${first}\n`);
    } catch {}
  }
  return anyCopied;
};

const bootstrapModel = () => {
  const vendorModelDir = path.join(VENDOR_DIR, 'model');
  ensureDir(vendorModelDir);
  const target = path.join(vendorModelDir, 'htdemucs.onnx');
  process.stdout.write(`\n◆ 配置 Demucs 模型 htdemucs.onnx\n`);
  if (checkAlreadyPresent(target, 'vendor/model')) return;

  for (const cand of findProjectModelCandidates()) {
    if (fileExists(cand)) {
      copyFileWithPerm(cand, target);
      const sizeMB = Math.round(fs.statSync(target).size / 1024 / 1024 * 10) / 10;
      process.stdout.write(`✅ 复制模型：${cand} → ${path.relative(PROJECT_ROOT, target)}\n`);
      process.stdout.write(`   大小：${sizeMB} MB\n`);
      return;
    }
  }
  process.stderr.write(`⚠️  未在项目默认目录与用户目录找到 htdemucs.onnx\n`);
  process.stderr.write(`   请手动将模型文件放到：${path.relative(PROJECT_ROOT, target)}\n`);
};

const bootstrapWinHint = () => {
  process.stdout.write(`\n◆ Windows 二进制\n`);
  process.stdout.write(`ℹ️  Windows 版 ffmpeg.exe / ffprobe.exe 会由你在打包前复制。\n`);
  process.stdout.write(`   目标位置：scripts/desktop/vendor/ffmpeg-win-x64/{ffmpeg.exe,ffprobe.exe}\n`);
};

const main = () => {
  process.stdout.write(`AirTone Studio · vendor 二进制自动引导\n`);
  process.stdout.write(`项目根：${PROJECT_ROOT}\n`);

  const platform = process.platform;
  if (platform === 'darwin') {
    const arch = detectMacArch();
    process.stdout.write(`检测平台：macOS ${arch}\n`);
    bootstrapMac(arch);
    if (process.argv.includes('--all') || process.argv.includes('--universal')) {
      const other = arch === 'arm64' ? 'x64' : 'arm64';
      process.stdout.write(`\n（检测到 --all / --universal，补充 ${other} 架构检查）\n`);
      bootstrapMac(other);
    }
  } else if (platform === 'win32') {
    process.stdout.write(`检测平台：win32 ${process.arch}\n`);
    process.stdout.write(`Windows vendor 目录就绪，稍后放置二进制：scripts/desktop/vendor/ffmpeg-win-x64/\n`);
  } else {
    process.stdout.write(`检测平台：${platform} ${process.arch}（跳过 ffmpeg 自动复制，请自行放 vendor）\n`);
  }

  bootstrapModel();
  bootstrapWinHint();

  process.stdout.write(`\n🎉 vendor 自动引导完成！\n`);
};

main();
