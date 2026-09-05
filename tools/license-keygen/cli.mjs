#!/usr/bin/env node
/* eslint-disable no-console */
/* ============================================================
 * AirTone Studio · License Key Generator (CLI)
 * ------------------------------------------------------------
 * 独立脚本，不依赖 monorepo 构建，直接用 Node 运行即可。
 *
 * 用法:
 *   node tools/license-keygen/cli.mjs --generate-keypair
 *       一次性：生成 Ed25519 公私钥，输出公钥（贴回代码常量）
 *       + 私钥 PEM（建议保存在 ~/.airtone/license-keygen-private.pem）
 *
 *   node tools/license-keygen/cli.mjs --issue <MACHINE_ID> --private-key <pemPath>
 *       为某个机器码签发永久免费激活码（ATSK-xxxx-...）
 *
 * 私钥一旦打印、保存，请勿进任何仓库！
 * ============================================================ */

import { generateKeyPairSync, sign, verify } from "node:crypto";
import { createHash, createHmac } from "node:crypto";
import * as os from "node:os";
import * as fs from "node:fs";
import * as path from "node:path";

/* ============ 常量（需与 apps/* 中的对应常量保持一致） ============ */

const SALT_PARTS = ["A", "I", "R", "_", "M", "E", "L", "O", "S", "I", "A", "N", "_", "S", "A", "L", "T", "_", "v", "1"];
const MACHINE_ID_RUNTIME_SALT = SALT_PARTS.join("");

const HMAC_SECRET_PARTS = ["A", "I", "R", "_", "M", "E", "L", "O", "S", "I", "A", "N", "_", "K", "E", "Y", "_", "H", "M", "A", "C", "_", "v", "1"];
const MACHINE_ID_HMAC_SECRET = HMAC_SECRET_PARTS.join("");

const LICENSE_MAGIC = Buffer.from([0x41, 0x54]);
const LICENSE_WRAP_BYTE = 0x5a;
const LICENSE_VERSION = 1;
const LICENSE_KEY_PREFIX = "ATSK";

/* ============ 机器码 (与 apps/api/src/shared/license.ts 保持一致) ============ */

function firstMacAddress() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(ifaces)) {
    const list = ifaces[name] ?? [];
    for (const iface of list) {
      if (!iface.internal && iface.mac && iface.mac !== "00:00:00:00:00:00") candidates.push(iface.mac);
    }
  }
  if (candidates.length === 0) candidates.push("00:00:00:00:00:00");
  return candidates.sort()[0];
}

export function computeMachineId() {
  const hostname = os.hostname() || "";
  const platform = (os.platform() ?? "") + (os.arch() ?? "");
  const mac = firstMacAddress();
  const totalmem = String(os.totalmem() ?? 0);
  const cpus = os.cpus() ?? [];
  const cpuModel = (cpus[0]?.model ?? "") + "|" + String(cpus.length);
  const user = (os.homedir() ?? "") + "|" + (os.userInfo?.()?.username ?? "");
  const joined = [hostname, platform, mac, totalmem, cpuModel, user, MACHINE_ID_RUNTIME_SALT].join("|");
  const digest = createHash("sha256").update(joined, "utf8").digest("hex").toUpperCase();
  return digest.slice(0, 24);
}

export function normalizeMachineId(raw) {
  return raw.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 24);
}

export function formatMachineDisplay(id) {
  const n = normalizeMachineId(id);
  return n.length === 24
    ? `${n.slice(0, 4)}-${n.slice(4, 8)}-${n.slice(8, 12)}-${n.slice(12, 16)}-${n.slice(16, 20)}-${n.slice(20, 24)}`
    : n;
}

export function computeMachineIdPayloadHash(machineId) {
  const h = createHmac("sha256", MACHINE_ID_HMAC_SECRET).update(machineId, "utf8").digest();
  return Buffer.from(h.subarray(0, 8));
}

/* ============ BASE32 ============ */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BASE32_MAP = {};
for (let i = 0; i < BASE32_ALPHABET.length; i++) BASE32_MAP[BASE32_ALPHABET[i]] = i;

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += BASE32_ALPHABET[(value >>> bits) & 0x1f];
    }
  }
  if (bits > 0) {
    value <<= (5 - bits);
    out += BASE32_ALPHABET[value & 0x1f];
  }
  return out;
}

export function base32Decode(s) {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const bytes = [];
  let bits = 0;
  let value = 0;
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_MAP[clean[i]];
    if (idx === undefined) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 0xff);
    }
  }
  return Buffer.from(bytes);
}

/* ============ Payload ============ */

export function buildPayload({ version, issueAt, machineIdHash }) {
  const body = Buffer.alloc(15);
  LICENSE_MAGIC.copy(body, 0);
  body.writeUInt8(version & 0xff, 2);
  body.writeUInt32BE(Math.floor(issueAt) >>> 0, 3);
  Buffer.from(machineIdHash).copy(body, 7);
  return body;
}

export function parsePayload(body) {
  if (body.length !== 15) return null;
  if (body[0] !== LICENSE_MAGIC[0] || body[1] !== LICENSE_MAGIC[1]) return null;
  const version = body.readUInt8(2);
  if (version !== 1) return null;
  const issueAt = body.readUInt32BE(3) >>> 0;
  const machineIdHash = body.subarray(7, 15);
  return { version, issueAt, machineIdHash };
}

/* ============ Ed25519 Key 工具 ============ */

export function generateKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const spki = publicKey;
  const pkcs8 = privateKey;
  const publicKeyHex = extractRawEd25519FromSpki(spki).toString("hex");
  return { publicKey, privateKey, publicKeyHex };
}

function extractRawEd25519FromSpki(pem) {
  const inner = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  const der = Buffer.from(inner, "base64");
  if (der.length < 44) throw new Error("Bad SPKI DER length");
  return der.subarray(der.length - 32);
}

function extractRawEd25519FromPkcs8(pem) {
  const inner = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const der = Buffer.from(inner, "base64");
  if (der.length < 48) throw new Error("Bad PKCS8 DER length");
  return der.subarray(der.length - 32);
}

function publicKeyHexToKeyObject(hex) {
  const raw = Buffer.from(hex, "hex");
  const pre = Buffer.from("302a300506032b6570032100", "hex");
  return {
    key: Buffer.concat([pre, raw]),
    format: "der",
    type: "spki",
  };
}

function privateKeyPemToKeyObject(pem) {
  return { key: pem, format: "pem", type: "pkcs8" };
}

/* ============ 校验 / 签发 ============ */

export function verifyLicenseKey(licenseKeyRaw, machineId, publicKeyHexOverride) {
  const key = licenseKeyRaw.toUpperCase().replace(/[^A-Z2-7]/g, "");
  if (!key.startsWith(LICENSE_KEY_PREFIX)) return { ok: false, reason: "KEY_PREFIX_MISMATCH", payload: null };
  const decoded = base32Decode(key.slice(4));
  if (decoded.length < 1) return { ok: false, reason: "KEY_TOO_SHORT", payload: null };
  if (decoded[0] !== LICENSE_WRAP_BYTE) return { ok: false, reason: "KEY_WRAP_BYTE", payload: null };
  const inner = decoded.subarray(1);
  if (inner.length !== 79) return { ok: false, reason: "KEY_BAD_LENGTH", payload: null };
  const payloadBuf = inner.subarray(0, 15);
  const signature = inner.subarray(15, 79);
  const payload = parsePayload(payloadBuf);
  if (!payload) return { ok: false, reason: "PAYLOAD_INVALID", payload: null };
  const pub = publicKeyHexToKeyObject(publicKeyHexOverride);
  let valid = false;
  try { valid = verify(null, payloadBuf, pub, signature); } catch {}
  if (!valid) return { ok: false, reason: "SIGNATURE_INVALID", payload };
  const expected = computeMachineIdPayloadHash(machineId);
  if (!expected.equals(payload.machineIdHash)) return { ok: false, reason: "MACHINE_MISMATCH", payload };
  return { ok: true, reason: "", payload };
}

export function issueLicenseKey(machineIdRaw, privateKeyPem, { issueAt = Math.floor(Date.now() / 1000), version = LICENSE_VERSION } = {}) {
  const machineId = normalizeMachineId(machineIdRaw);
  if (machineId.length !== 24) throw new Error(`MACHINE_ID 格式不正确：${machineIdRaw}`);
  const machineIdHash = computeMachineIdPayloadHash(machineId);
  const payloadBuf = buildPayload({ version, issueAt, machineIdHash });
  const signature = sign(null, payloadBuf, privateKeyPemToKeyObject(privateKeyPem));
  if (signature.length !== 64) throw new Error(`unexpected signature length ${signature.length}`);
  const inner = Buffer.concat([payloadBuf, signature]);
  const wrapped = Buffer.concat([Buffer.from([LICENSE_WRAP_BYTE]), inner]);
  const b32Raw = base32Encode(wrapped);
  const targetB32Len = 128;
  let b32;
  if (b32Raw.length >= targetB32Len) b32 = b32Raw.slice(0, targetB32Len);
  else b32 = b32Raw.padEnd(targetB32Len, "A");
  const key = `${LICENSE_KEY_PREFIX}${b32}`;
  return {
    machineId,
    machineIdDisplay: formatMachineDisplay(machineId),
    licenseKey: key,
    licenseKeyDisplay: formatLicenseKeyDisplay(key),
    issueAt,
    version,
  };
}

export function formatLicenseKeyDisplay(raw) {
  const n = raw.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const len = n.length;
  if (len <= 8) return n;
  const tail = n.slice(4);
  const chunks = [n.slice(0, 4)];
  for (let i = 0; i < tail.length; i += 7) chunks.push(tail.slice(i, i + 7));
  return chunks.filter(Boolean).join("-");
}

/* ============ CLI 入口 ============ */

function printUsage() {
  console.log(`
AirTone Studio · License Key Generator v1.0

  USAGE:
    node tools/license-keygen/cli.mjs --generate-keypair
    node tools/license-keygen/cli.mjs --issue <MACHINE_ID> --private-key <PEM_PATH>
    node tools/license-keygen/cli.mjs --verify <ATSK-XXXX...> --machine-id <MACHINE_ID> --public-key-hex <HEX>
    node tools/license-keygen/cli.mjs --print-local-machine-id

  EXAMPLE:
    # 1) 一次性生成公私钥：
      node tools/license-keygen/cli.mjs --generate-keypair
      # ⚠️ 私钥保存到  ~/.airtone/license-keygen-private.pem 并打印备份！
      #    把输出的 Public Key Hex 贴回：
      #      apps/api/src/shared/license.ts  → LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS
      #      apps/web/src/constants/license.ts → LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS

    # 2) 用户在微信群里发机器码后，签发永久激活码：
      node tools/license-keygen/cli.mjs \\
        --issue A1B2-C3D4-E5F6-G7H8-I9J0-K1L2 \\
        --private-key ~/.airtone/license-keygen-private.pem
`);
}

function main() {
  const args = process.argv.slice(2);
  const has = (k) => args.includes(k);
  const get = (k) => args.includes(k) ? args[args.indexOf(k) + 1] : undefined;

  if (has("--help") || has("-h") || args.length === 0) {
    printUsage();
    return;
  }

  if (has("--generate-keypair")) {
    const { publicKey, privateKey, publicKeyHex } = generateKeypair();
    const parts = [];
    for (let i = 0; i < publicKeyHex.length; i += 1) parts.push(publicKeyHex[i]);
    const partsLiteral = parts.map((c) => `"${c}"`).join(", ");
    console.log("\n========== Ed25519 Key Pair Generated ==========\n");
    console.log("Public Key (PEM, 保存备用）:");
    console.log(publicKey);
    console.log("Private Key (PEM, 绝密！仅保存在运营同事本地 & 打印备份，永不进代码):");
    console.log(privateKey);
    console.log("Public Key Hex (32 Byte / 64 Hex):");
    console.log("  ", publicKeyHex);
    console.log("\n把上面 publicKeyHex 以字符数组形式写入以下两处常量：");
    console.log("  apps/api/src/shared/license.ts  → PUBLIC_KEY_HEX_PARTS = [" + partsLiteral + "]");
    console.log("  apps/web/src/constants/license.ts → PUBLIC_KEY_HEX_PARTS = [" + partsLiteral + "]");
    console.log("\n⚠️  不要把上面 Private Key PEM 内容贴回任何代码，请另存为 PEM 文件并设置 chmod 600。");
    console.log("💾 建议默认保存路径：~/.airtone/license-keygen-private.pem （配合 --private-key 参数使用）\n");
    return;
  }

  if (has("--print-local-machine-id")) {
    const id = computeMachineId();
    console.log("本地机器码（本机运行 keygen 脚本时所得）：");
    console.log("  normalized: ", id);
    console.log("  display:    ", formatMachineDisplay(id));
    return;
  }

  if (has("--issue")) {
    const machineIdArg = get("--issue");
    const privateKeyPath = get("--private-key");
    if (!machineIdArg || !privateKeyPath) {
      console.error("ERR: --issue 需要同时提供 --private-key <pemPath>。参见 --help。");
      process.exit(1);
    }
    const pem = fs.readFileSync(path.resolve(privateKeyPath), "utf8");
    const result = issueLicenseKey(machineIdArg, pem);
    console.log("\n========== AirTone Studio · 激活码签发成功 ==========\n");
    console.log("  机器码 (Machine ID)   :", result.machineIdDisplay);
    console.log("  签发时间 (issued At)  :", new Date(result.issueAt * 1000).toLocaleString());
    console.log("  授权版本 (Version)    : v" + result.version + " · 永久免费版");
    console.log("\n  ✅ 激活码 (可直接复制粘贴)：");
    console.log("    ", result.licenseKeyDisplay);
    console.log("\n  ✅ 紧凑格式（无分段）：");
    console.log("    ", result.licenseKey);
    console.log("\n请复制激活码，发送给用户填入 AirTone Studio【激活】页面。\n");
    return;
  }

  if (has("--verify")) {
    const key = get("--verify");
    const machineId = get("--machine-id");
    const publicKeyHex = get("--public-key-hex");
    if (!key || !machineId || !publicKeyHex) {
      console.error("ERR: --verify 需要同时提供 --machine-id <ID> 与 --public-key-hex <HEX>。");
      process.exit(1);
    }
    const r = verifyLicenseKey(key, machineId, publicKeyHex);
    console.log("verify:", r);
    process.exit(r.ok ? 0 : 2);
  }

  console.error("未识别的参数，参见 --help。");
  process.exit(1);
}

main();
