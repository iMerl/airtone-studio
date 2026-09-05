import * as os from "os";
import * as crypto from "node:crypto";

const SALT_PARTS = ["A", "I", "R", "_", "M", "E", "L", "O", "S", "I", "A", "N", "_", "S", "A", "L", "T", "_", "v", "1"];
export const MACHINE_ID_RUNTIME_SALT = SALT_PARTS.join("");

const HMAC_SECRET_PARTS = ["A", "I", "R", "_", "M", "E", "L", "O", "S", "I", "A", "N", "_", "K", "E", "Y", "_", "H", "M", "A", "C", "_", "v", "1"];
export const MACHINE_ID_HMAC_SECRET = HMAC_SECRET_PARTS.join("");

const LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS = ["7", "5", "a", "d", "a", "a", "2", "a", "6", "6", "f", "8", "2", "4", "7", "0", "3", "f", "c", "c", "8", "e", "1", "e", "5", "0", "d", "b", "f", "b", "f", "4", "a", "1", "6", "f", "9", "f", "9", "f", "8", "e", "1", "a", "b", "6", "9", "7", "2", "4", "8", "0", "0", "c", "c", "e", "4", "4", "7", "a", "6", "c", "6", "0"];
export const LICENSE_ED25519_PUBLIC_KEY_HEX = LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS.join("");

export const TRIAL_DAYS = 14;
export const LICENSE_MAGIC_BYTES = Buffer.from([0x41, 0x54]);
export const LICENSE_WRAP_BYTE = 0x5a;
export const LICENSE_VERSION = 1;

function firstMacAddress(): string {
  const ifaces = os.networkInterfaces();
  const candidates: string[] = [];
  for (const name of Object.keys(ifaces)) {
    const list = ifaces[name] ?? [];
    for (const iface of list) {
      if (!iface.internal && iface.mac && iface.mac !== "00:00:00:00:00:00") {
        candidates.push(iface.mac);
      }
    }
  }
  if (candidates.length === 0) candidates.push("00:00:00:00:00:00");
  const sorted = candidates.slice().sort();
  return sorted[0] ?? "00:00:00:00:00:00";
}

export function computeMachineId(): string {
  const hostname = os.hostname() || "";
  const platform = (os.platform() ?? "") + (os.arch() ?? "");
  const mac = firstMacAddress();
  const totalmem = String(os.totalmem() ?? 0);
  const cpus = os.cpus() ?? [];
  const cpuModel = (cpus[0]?.model ?? "") + "|" + String(cpus.length);
  const user = (os.homedir() ?? "") + "|" + (os.userInfo?.()?.username ?? "");
  const joined = [hostname, platform, mac, totalmem, cpuModel, user, MACHINE_ID_RUNTIME_SALT].join("|");
  const digest = crypto.createHash("sha256").update(joined, "utf8").digest("hex").toUpperCase();
  return digest.slice(0, 24);
}

export function computeMachineIdPayloadHash(machineId: string): Buffer {
  const h = crypto.createHmac("sha256", MACHINE_ID_HMAC_SECRET).update(machineId, "utf8").digest();
  return h.subarray(0, 8);
}

export function formatMachineDisplay(id: string): string {
  const n = id.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 24);
  if (n.length !== 24) return n;
  return `${n.slice(0, 4)}-${n.slice(4, 8)}-${n.slice(8, 12)}-${n.slice(12, 16)}-${n.slice(16, 20)}-${n.slice(20, 24)}`;
}

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BASE32_MAP: Record<string, number> = {};
for (let i = 0; i < BASE32_ALPHABET.length; i++) BASE32_MAP[BASE32_ALPHABET[i] as string] = i as number;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | (buf[i] ?? 0);
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      const c = BASE32_ALPHABET[(value >>> bits) & 0x1f];
      if (typeof c === "string") out += c;
    }
  }
  if (bits > 0) {
    value <<= (5 - bits);
    const c = BASE32_ALPHABET[value & 0x1f];
    if (typeof c === "string") out += c;
  }
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (!ch) continue;
    const idx = BASE32_MAP[ch];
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

export interface LicensePayload {
  version: number;
  issueAt: number;
  machineIdHash: Buffer;
}

export function buildLicensePayload(p: LicensePayload): Buffer {
  const body = Buffer.alloc(15);
  LICENSE_MAGIC_BYTES.copy(body, 0);
  body.writeUInt8(p.version & 0xff, 2);
  body.writeUInt32BE(Math.floor(p.issueAt) >>> 0, 3);
  p.machineIdHash.copy(body, 7);
  return body;
}

export function parseLicensePayload(body: Buffer): LicensePayload | null {
  if (body.length !== 15) return null;
  if (body[0] !== LICENSE_MAGIC_BYTES[0] || body[1] !== LICENSE_MAGIC_BYTES[1]) return null;
  const version = body.readUInt8(2);
  if (version !== 1) return null;
  const issueAt = body.readUInt32BE(3) >>> 0;
  const machineIdHash = body.subarray(7, 15);
  return { version, issueAt, machineIdHash };
}

function publicKeyObject(): crypto.KeyObject {
  const raw = Buffer.from(LICENSE_ED25519_PUBLIC_KEY_HEX, "hex");
  return crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]), format: "der", type: "spki" });
}

export function ed25519Verify(signature: Buffer, payload: Buffer, publicKeyHex: string = LICENSE_ED25519_PUBLIC_KEY_HEX): boolean {
  try {
    let keyObj: crypto.KeyObject;
    if (publicKeyHex === LICENSE_ED25519_PUBLIC_KEY_HEX) keyObj = publicKeyObject();
    else {
      const raw = Buffer.from(publicKeyHex, "hex");
      keyObj = crypto.createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), raw]), format: "der", type: "spki" });
    }
    return crypto.verify(null, payload, keyObj, signature);
  } catch {
    return false;
  }
}

export interface VerifyResult {
  ok: boolean;
  reason: string;
  payload: LicensePayload | null;
}

export function verifyLicenseKey(licenseKeyRaw: string, machineId: string): VerifyResult {
  const key = licenseKeyRaw.toUpperCase().replace(/[^A-Z2-7]/g, "");
  if (!key.startsWith("ATSK")) return { ok: false, reason: "KEY_PREFIX_MISMATCH", payload: null };
  const decoded = base32Decode(key.slice(4));
  if (decoded.length < 1) return { ok: false, reason: "KEY_TOO_SHORT", payload: null };
  if (decoded[0] !== LICENSE_WRAP_BYTE) return { ok: false, reason: "KEY_WRAP_BYTE", payload: null };
  const inner = decoded.subarray(1);
  if (inner.length !== 79) return { ok: false, reason: "KEY_BAD_LENGTH", payload: null };
  const payloadBuf = inner.subarray(0, 15);
  const signature = inner.subarray(15, 79);
  const payload = parseLicensePayload(payloadBuf);
  if (!payload) return { ok: false, reason: "PAYLOAD_INVALID", payload: null };
  if (!ed25519Verify(signature, payloadBuf)) return { ok: false, reason: "SIGNATURE_INVALID", payload };
  const expected = computeMachineIdPayloadHash(machineId);
  if (!expected.equals(payload.machineIdHash)) return { ok: false, reason: "MACHINE_MISMATCH", payload };
  return { ok: true, reason: "", payload };
}
