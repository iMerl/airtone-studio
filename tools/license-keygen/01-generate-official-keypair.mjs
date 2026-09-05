#!/usr/bin/env node
/* ============================================================
 * AirTone Studio · 01 · 生成正式密钥对 (跨平台)
 * ------------------------------------------------------------
 * 用法 (Mac / Linux / Windows 通用)：
 *   node tools/license-keygen/01-generate-official-keypair.mjs
 *
 * 或 Windows 双击运行：tools/license-keygen/double-click-run.bat
 * ============================================================ */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { spawnSync, execSync } from "node:child_process";

const PLATFORM = os.platform();
const PROJECT_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "../..");
const CLI_PATH = path.join(PROJECT_ROOT, "tools", "license-keygen", "cli.mjs");

const AIR_DIRNAME = ".airtone";
const AIR_DIR = PLATFORM === "win32"
  ? path.join(process.env.USERPROFILE || os.homedir(), AIR_DIRNAME)
  : path.join(os.homedir(), AIR_DIRNAME);

const pad2 = (n) => String(n).padStart(2, "0");
const now = new Date();
const TS = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}-${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
const OUT_FILE = path.join(AIR_DIR, `密钥对-正式生成-${TS}.txt`);
const PEM_FILE = path.join(AIR_DIR, "license-keygen-private.pem");

function log(...args) { console.log(...args); }
function logWarn(...a) { console.warn("\x1b[33m⚠\x1b[0m ", ...a); }
function logError(...a) { console.error("\x1b[31m❌\x1b[0m ", ...a); }
function logOK(...a) { console.log("\x1b[32m✅\x1b[0m ", ...a); }
function logInfo(...a) { console.log("\x1b[36m📌\x1b[0m ", ...a); }

function chmod(p, mode) {
  try { if (PLATFORM !== "win32") fs.chmodSync(p, mode); } catch {}
}

function openFolder(p) {
  try {
    if (PLATFORM === "darwin") spawnSync("open", [p], { stdio: "ignore" });
    else if (PLATFORM === "win32") spawnSync("explorer", [p], { stdio: "ignore" });
    else if (PLATFORM === "linux") spawnSync("xdg-open", [p], { stdio: "ignore" });
  } catch {}
}

function extractPubHex(txt) {
  const m = txt.match(/Public Key Hex.*\(32 Byte \/ 64 Hex\):[\s\S]{0,40}?([0-9a-f]{64})/m);
  return m ? m[1] : null;
}

function hasNode() {
  const r = spawnSync("node", ["--version"], { stdio: "pipe" });
  return r.status === 0;
}

/* ----------------- main ----------------- */
log("");
log("=".repeat(64));
log("   AirTone Studio  ·  01 · 生成正式授权密钥对 (Mac / Win / Linux)");
log("=".repeat(64));
log("");

if (!fs.existsSync(CLI_PATH)) {
  logError(`找不到 keygen CLI 脚本：${CLI_PATH}`);
  process.exit(1);
}
if (!hasNode()) {
  logError("没找到 node 命令。请先安装 Node.js LTS  →  https://nodejs.org/");
  logError("       装完之后关闭所有终端 / PowerShell / CMD 窗口，重新打开再跑一次。");
  process.exit(1);
}

log("🖥  当前操作系统  ：", (() => {
  switch (PLATFORM) {
    case "darwin": return "macOS";
    case "win32":  return "Windows";
    case "linux":  return "Linux";
    default:       return PLATFORM;
  }
})());
log("📁 项目根目录    ：", PROJECT_ROOT);
log("🗝  私钥存放目录  ：", AIR_DIR);
log("🗓  本次生成时间  ：", TS);
log("");

if (!fs.existsSync(AIR_DIR)) {
  fs.mkdirSync(AIR_DIR, { recursive: true });
  chmod(AIR_DIR, 0o700);
}

log("🔐 正在生成 Ed25519 密钥对 …");
let txtOut;
try {
  txtOut = execSync(`node "${CLI_PATH}" --generate-keypair`, { encoding: "utf8", timeout: 30000 });
} catch (e) {
  logError("生成密钥对失败：", e.message);
  process.exit(1);
}
fs.writeFileSync(OUT_FILE, txtOut, { encoding: "utf8" });
chmod(OUT_FILE, 0o600);

/* 提取私钥段落，写入 PEM */
const pemLines = [];
let inKey = false;
for (const line of txtOut.split(/\r?\n/)) {
  if (line.includes("-----BEGIN PRIVATE KEY-----")) inKey = true;
  if (inKey) pemLines.push(line);
  if (line.includes("-----END PRIVATE KEY-----")) inKey = false;
}
if (pemLines.length < 3) {
  logError("在生成的 txt 里找不到私钥 BEGIN/END PRIVATE KEY，请检查：" + OUT_FILE);
  process.exit(1);
}
fs.writeFileSync(PEM_FILE, pemLines.join(os.EOL) + os.EOL, { encoding: "utf8" });
chmod(PEM_FILE, 0o600);

const pubHex = extractPubHex(txtOut);
if (!pubHex || pubHex.length !== 64) {
  logError(`公钥提取失败 (len=${pubHex ? pubHex.length : "null"})，请检查：${OUT_FILE}`);
  process.exit(1);
}

log("");
logOK("正式密钥对生成成功！");
log("");
log("─".repeat(64));
log("  🗝  私钥文件 (绝密！绝不能外传/上云/发群)：");
log("    ", PEM_FILE);
log("");
log("  📄 完整备份 txt (请立刻【打印出来】+ 锁保险柜)：");
log("    ", OUT_FILE);
log("");
log("  🔑 Public Key Hex (64 Hex / 32 Byte)：");
log("    ", pubHex);
log("─".repeat(64));
log("");
logInfo("下一步：");
log("  1) 【现在立刻！】 把上面那个 txt 备份文件【打印出来】，对折密封，锁公司保险柜。");
log("  2) 接着运行：  node tools/license-keygen/02-format-public-key.mjs");
log("     → 它会自动读取今天这份 txt 备份，输出可直接粘贴到");
log("       apps/api/src/shared/license.ts 的 TypeScript 数组格式。");
log("  3) 最后跑：  node tools/license-keygen/03-self-test-roundtrip.mjs");
log("     验证『本机机器码 → 签发 → 校验』闭环是否通过。");
log("");
if (PLATFORM === "win32") {
  log("💡 Windows 下想直接在资源管理器打开上面目录：");
  log(`    explorer "${AIR_DIR}"`);
}
openFolder(AIR_DIR);
