#!/usr/bin/env node
/* ============================================================
 * AirTone Studio · 03 · 密钥对闭环自测 (跨平台)
 *   1) 本机机器码
 *   2) 用 ~/.airtone/license-keygen-private.pem 签发
 *   3) 用正式公钥 verify
 * ============================================================ */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { execSync } from "node:child_process";

const PLATFORM = os.platform();
const PROJECT_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "../..");
const CLI_PATH = path.join(PROJECT_ROOT, "tools", "license-keygen", "cli.mjs");
const AIR_DIR = PLATFORM === "win32"
  ? path.join(process.env.USERPROFILE || os.homedir(), ".airtone")
  : path.join(os.homedir(), ".airtone");
const PEM_FILE = path.join(AIR_DIR, "license-keygen-private.pem");

function log(...a) { console.log(...a); }
function logError(...a) { console.error("\x1b[31m❌\x1b[0m ", ...a); }
function logOK(...a) { console.log("\x1b[32m✅\x1b[0m ", ...a); }

function findLatestBackup() {
  if (!fs.existsSync(AIR_DIR)) return null;
  const files = fs.readdirSync(AIR_DIR)
    .filter((n) => /^密钥对-正式生成-.*\.txt$/.test(n))
    .map((n) => {
      const p = path.join(AIR_DIR, n);
      try { return { path: p, mtime: fs.statSync(p).mtimeMs }; } catch { return null; }
    })
    .filter(Boolean)
    .sort((a, b) => b.mtime - a.mtime);
  return files[0] ?? null;
}

function extractPubHex(txt) {
  const m = txt.match(/Public Key Hex.*\(32 Byte \/ 64 Hex\):[\s\S]{0,40}?([0-9a-f]{64})/m);
  return m ? m[1] : null;
}

function nodeRun(arg, { allowFailure = false, timeout = 20000 } = {}) {
  try { return execSync(`node "${CLI_PATH}" ${arg}`, { encoding: "utf8", timeout, stdio: ["ignore", "pipe", allowFailure ? "pipe" : "inherit"] }); }
  catch (e) { if (allowFailure) return e.stdout + (e.stderr || ""); throw e; }
}

log("");
log("=".repeat(64));
log("   AirTone Studio  ·  03 · 密钥对闭环自测 (Mac / Win / Linux)");
log("=".repeat(64));
log("");

/* 检查依赖 */
for (const f of [CLI_PATH, PEM_FILE]) {
  if (!fs.existsSync(f)) {
    logError(`缺少文件：${f}`);
    if (f === PEM_FILE) log("   → 请先运行：node tools/license-keygen/01-generate-official-keypair.mjs");
    process.exit(1);
  }
}
const latest = findLatestBackup();
if (!latest) {
  logError("找不到密钥对备份 txt（密钥对-正式生成-*.txt），请先运行 01");
  process.exit(1);
}
const pubHex = extractPubHex(fs.readFileSync(latest.path, { encoding: "utf8" }));
if (!pubHex || pubHex.length !== 64) {
  logError("公钥提取失败");
  process.exit(1);
}

log("🔍 私钥：", PEM_FILE);
log("🔑 公钥 (", pubHex.length, "hex)：", pubHex.slice(0, 8) + "…" + pubHex.slice(-8));
log("");

log("[1/3] 打印本机机器码 …");
const midRaw = nodeRun("--print-local-machine-id");
const midMatch = midRaw.match(/normalized:\s+([A-F0-9]{24})/);
const dispMatch = midRaw.match(/display:\s+([A-F0-9-]{29})/);
if (!midMatch) { logError("机器码解析失败\n" + midRaw); process.exit(1); }
const machineId = midMatch[1];
log("      ✓ normalized: ", machineId);
log("      ✓ display   : ", dispMatch ? dispMatch[1] : "N/A");
log("");

log("[2/3] 签发激活码 (--issue) …");
const issueOut = nodeRun(`--issue "${machineId}" --private-key "${PEM_FILE}"`);
const compactMatch = issueOut.match(/紧凑格式[^\n]*\n\s+([A-Z2-7]+)/);
const displayMatch = issueOut.match(/激活码[^\n]*可直接[^\n]*\n\s+([A-Z2-7-]+)/);
if (!compactMatch) { logError("解析紧凑激活码失败\n" + issueOut); process.exit(1); }
const compact = compactMatch[1];
log("      ✓ compact (", compact.length, " chars)：", compact.slice(0, 16) + "…" + compact.slice(-8));
log("      ✓ display              ：", displayMatch ? displayMatch[1] : "N/A");
log("");

log("[3/3] 端到端 verify (--verify) …");
const verifyOut = nodeRun(`--verify "${compact}" --machine-id "${machineId}" --public-key-hex "${pubHex}"`, { allowFailure: true });
const okMatch = verifyOut.match(/ok:\s*(true|false)/);
const reasonMatch = verifyOut.match(/reason:\s*"*([A-Z_]*)"*/);
const ok = okMatch ? okMatch[1] === "true" : false;
const reason = reasonMatch ? reasonMatch[1] : "";
log("      ok=", ok ? "true" : "false", reason ? (" reason=" + reason) : "");
log("");

if (ok) {
  logOK("🎉 闭环自测通过！");
  log("");
  log("   - 公/私钥对正常");
  log("   - 机器码 hash 与 API 端 HMAC 算法一致");
  log("   - BASE32 / wrap byte / payload 结构全部对齐");
  log("");
  log("  现在可以放心把 02 脚本生成的 TypeScript 数组，贴到");
  log("  apps/api/src/shared/license.ts 的 LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS");
  log("  上，然后按运营手册开始日常给用户签发激活码。");
  process.exit(0);
} else {
  logError("闭环自测失败 (ok=false, reason=" + (reason || "UNKNOWN") + ")");
  log("");
  log("  完整 verify 输出如下（把下面这块发给开发）：");
  log("  ", "─".repeat(60));
  for (const line of verifyOut.split(/\r?\n/).slice(0, 30)) console.log("   ", line);
  log("  ", "─".repeat(60));
  process.exit(2);
}
