/* ============================================================
 * AirTone Studio · License Core (shared by CLI & Web)
 * ------------------------------------------------------------
 * 纯函数模块，不依赖 monorepo 构建；所有加密 / 编码 / Payload 逻辑
 * 必须与 apps/api/src/shared/license.ts 保持字节级一致。
 * ============================================================ */

import { generateKeyPairSync, sign, verify } from "node:crypto";
import { createHash, createHmac } from "node:crypto";
import * as os from "node:os";

/* ============ 常量（需与 apps/* 中的对应常量保持一致） ============ */

const SALT_PARTS = ["A", "I", "R", "_", "M", "E", "L", "O", "S", "I", "A", "N", "_", "S", "A", "L", "T", "_", "v", "1"];
const MACHINE_ID_RUNTIME_SALT = SALT_PARTS.join("");

const HMAC_SECRET_PARTS = ["A", "I", "R", "_", "M", "E", "L", "O", "S", "I", "A", "N", "_", "K", "E", "Y", "_", "H", "M", "A", "C", "_", "v", "1"];
const MACHINE_ID_HMAC_SECRET = HMAC_SECRET_PARTS.join("");

const LICENSE_MAGIC = Buffer.from([0x41, 0x54]);
const LICENSE_WRAP_BYTE = 0x5a;
const LICENSE_VERSION = 1;
const LICENSE_KEY_PREFIX = "ATSK";

export const LICENSE_CONSTANTS = Object.freeze({
  SALT_PARTS,
  MACHINE_ID_RUNTIME_SALT,
  HMAC_SECRET_PARTS,
  MACHINE_ID_HMAC_SECRET,
  LICENSE_MAGIC: Array.from(LICENSE_MAGIC),
  LICENSE_WRAP_BYTE,
  LICENSE_VERSION,
  LICENSE_KEY_PREFIX,
});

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

export function extractRawEd25519FromSpki(pem) {
  const inner = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  const der = Buffer.from(inner, "base64");
  if (der.length < 44) throw new Error("Bad SPKI DER length");
  return der.subarray(der.length - 32);
}

export function extractRawEd25519FromPkcs8(pem) {
  const inner = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const der = Buffer.from(inner, "base64");
  if (der.length < 48) throw new Error("Bad PKCS8 DER length");
  return der.subarray(der.length - 32);
}

export function publicKeyHexToKeyObject(hex) {
  const raw = Buffer.from(hex, "hex");
  const pre = Buffer.from("302a300506032b6570032100", "hex");
  return {
    key: Buffer.concat([pre, raw]),
    format: "der",
    type: "spki",
  };
}

export function privateKeyPemToKeyObject(pem) {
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

export const VERIFY_REASON_CN = Object.freeze({
  KEY_PREFIX_MISMATCH: "激活码前缀不正确（缺少 ATSK 开头）",
  KEY_TOO_SHORT: "激活码太短（解码后不足）",
  KEY_WRAP_BYTE: "激活码包装字节不匹配（格式版本错误或内容损坏）",
  KEY_BAD_LENGTH: "激活码长度不正确（应为 132 字符紧凑版）",
  PAYLOAD_INVALID: "激活码内容解析失败（版本不匹配或内容被篡改）",
  SIGNATURE_INVALID: "激活码签名校验失败，请确认激活码完整、与发放时一致",
  MACHINE_MISMATCH: "机器码不匹配：该激活码绑定的不是这台电脑，请用户重新复制本机机器码申请",
});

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
