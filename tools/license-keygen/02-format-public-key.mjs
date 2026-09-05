#!/usr/bin/env node
/* ============================================================
 * AirTone Studio · 02 · 公钥 Hex → TypeScript 数组 (跨平台)
 * ------------------------------------------------------------
 * 用法：
 *   node tools/license-keygen/02-format-public-key.mjs
 * ============================================================ */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const PLATFORM = os.platform();
const AIR_DIR = PLATFORM === "win32"
  ? path.join(process.env.USERPROFILE || os.homedir(), ".airtone")
  : path.join(os.homedir(), ".airtone");

function log(...a) { console.log(...a); }
function logError(...a) { console.error("\x1b[31m❌\x1b[0m ", ...a); }
function logOK(...a) { console.log("\x1b[32m✅\x1b[0m ", ...a); }
function logInfo(...a) { console.log("\x1b[36m📌\x1b[0m ", ...a); }

function findLatestBackup() {
  if (!fs.existsSync(AIR_DIR)) return null;
  const files = fs.readdirSync(AIR_DIR)
    .filter((n) => /^密钥对-正式生成-.*\.txt$/.test(n))
    .map((n) => {
      const p = path.join(AIR_DIR, n);
      try { return { name: n, path: p, mtime: fs.statSync(p).mtimeMs }; } catch { return null; }
    })
    .filter(Boolean)
    .sort((a, b) => b.mtime - a.mtime);
  return files[0] ?? null;
}

function extractPubHex(txt) {
  const m = txt.match(/Public Key Hex.*\(32 Byte \/ 64 Hex\):[\s\S]{0,40}?([0-9a-f]{64})/m);
  return m ? m[1] : null;
}

log("");
log("=".repeat(64));
log("   AirTone Studio  ·  02 · 公钥 Hex → TypeScript 数组 (跨平台)");
log("=".repeat(64));
log("");

const latest = findLatestBackup();
if (!latest) {
  logError("还没有找到正式密钥对备份文件（密钥对-正式生成-*.txt）。");
  log("   请先运行：  node tools/license-keygen/01-generate-official-keypair.mjs");
  process.exit(1);
}

const txt = fs.readFileSync(latest.path, { encoding: "utf8" });
const pubHex = extractPubHex(txt);
if (!pubHex || pubHex.length !== 64) {
  logError(`从 ${latest.path} 提取公钥失败 (len=${pubHex ? pubHex.length : "null"})`);
  process.exit(1);
}

logOK(`找到最近的正式密钥备份：${latest.path}`);
log("   🔑 Public Key Hex (len=" + pubHex.length + ")：");
log("     ", pubHex);
log("");
log("─".repeat(64));
log("");
log("📋  【从 = 号开始，下面这一整行复制】，然后打开：");
log("     apps/api/src/shared/license.ts");
log("   找到第 10 行左右的 LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS，整行替换为：");
log("");
const parts = Array.from(pubHex).map((c) => `"${c}"`).join(", ");
log("const LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS = [" + parts + "];");
log("");
log("─".repeat(64));
log("");
logInfo("粘贴完成后，建议下一步跑：");
log("  node tools/license-keygen/03-self-test-roundtrip.mjs");
log("  做『本机机器码 → 签发激活码 → 本地校验』端到端闭环验证。");
log("");
