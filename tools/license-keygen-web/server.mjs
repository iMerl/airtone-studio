/* ============================================================
 * AirTone Studio · License Web · HTTP Server (Zero deps)
 * ------------------------------------------------------------
 * Node.js 原生 http.createServer 实现。
 * 安全模型：内网 0.0.0.0:4004 监听，叠加 ACCESS_TOKEN 鉴权；
 * 模块 B（密钥工具、上传 PEM、下载审计 CSV）仅限 127.0.0.1 访问。
 * ============================================================ */

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import url from "node:url";
import crypto from "node:crypto";

import * as core from "../license-keygen/license-core.mjs";
import { appendAudit, getTodayAuditCsvBuffer, getTodayAuditCsvPath } from "./audit-csv.mjs";

const PLATFORM = os.platform();
const PROJECT_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")));
const WEB_DIR = path.join(PROJECT_ROOT, "web");
const ENV_AIR_DIR = process.env.LICENSE_AIR_DIR ? path.resolve(process.env.LICENSE_AIR_DIR) : "";
const AIR_DIR = ENV_AIR_DIR || (PLATFORM === "win32"
  ? path.join(process.env.USERPROFILE || os.homedir(), ".airtone")
  : path.join(os.homedir(), ".airtone"));
const PEM_PATH = path.join(AIR_DIR, "license-keygen-private.pem");
export const _AIR_DIR = AIR_DIR;
export const _PEM_PATH = PEM_PATH;

const MIME = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
});

/* ---------- 配置（由 start.mjs 注入） ---------- */

/** @typedef {{
 *   port: number,
 *   accessToken: string,
 *   deployIps: string[],
 *   allowSubnets: string[],
 * }} ServerOptions */

/* ---------- 工具函数 ---------- */

function pad2(n) { return String(n).padStart(2, "0"); }
function tsYYYYMMDDHHMMSS(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}
function tsISO(d = new Date()) { return d.toISOString(); }
function isLoopback(ip) { return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1"; }
function normalizeIp(ip) {
  if (!ip) return "";
  if (ip.startsWith("::ffff:")) return ip.slice(7);
  return ip;
}

function normalizeToken(t) {
  if (typeof t !== "string") return "";
  return t.replace(/[-\s_]/g, "").toUpperCase();
}

function ipToInt(ipv4) {
  const parts = ipv4.split(".");
  if (parts.length !== 4) return NaN;
  const ints = parts.map(Number);
  if (ints.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return NaN;
  return (ints[0] << 24 >>> 0) + (ints[1] << 16) + (ints[2] << 8) + ints[3];
}
function parseCidr(cidr) {
  const [ipStr, bitsStr] = cidr.split("/");
  const ipInt = ipToInt(ipStr);
  const bits = bitsStr ? Number(bitsStr) : 32;
  if (Number.isNaN(ipInt) || Number.isNaN(bits) || bits < 0 || bits > 32) return null;
  const mask = bits === 0 ? 0 : ((0xffffffff << (32 - bits)) >>> 0);
  return { net: (ipInt & mask) >>> 0, mask };
}
function ipInSubnets(ip, subnets) {
  if (!subnets || subnets.length === 0) return true;
  const ipInt = ipToInt(ip);
  if (Number.isNaN(ipInt)) return false;
  for (const cidr of subnets) {
    const p = parseCidr(cidr);
    if (!p) continue;
    if (((ipInt & p.mask) >>> 0) === p.net) return true;
  }
  return false;
}

function refererAllowed(referer, origin, deployIps, port) {
  const candidates = [];
  candidates.push(`http://127.0.0.1:${port}`);
  candidates.push(`http://localhost:${port}`);
  for (const ip of deployIps) candidates.push(`http://${ip}:${port}`);
  const check = (s) => {
    if (!s) return false;
    return candidates.some((c) => s === c || s.startsWith(c + "/"));
  };
  return check(referer) || check(origin);
}

/* ---------- 本机私钥 / 备份工具 ---------- */

function ensureAirDir() {
  if (!fs.existsSync(AIR_DIR)) {
    fs.mkdirSync(AIR_DIR, { recursive: true });
    if (PLATFORM !== "win32") try { fs.chmodSync(AIR_DIR, 0o700); } catch {}
  }
}

function chmod600(p) {
  if (PLATFORM !== "win32") try { fs.chmodSync(p, 0o600); } catch {}
}

function pemStat() {
  ensureAirDir();
  try {
    if (!fs.existsSync(PEM_PATH)) return { exists: false, path: PEM_PATH };
    const st = fs.statSync(PEM_PATH);
    let modeStr = "";
    try {
      modeStr = (st.mode & 0o777).toString(8).padStart(3, "0");
    } catch {}
    return {
      exists: true,
      path: PEM_PATH,
      size: st.size,
      mtimeISO: new Date(st.mtimeMs).toISOString(),
      mode: modeStr,
    };
  } catch (e) {
    return { exists: false, path: PEM_PATH, error: e.message };
  }
}

function readPrivatePem() {
  const s = pemStat();
  if (!s.exists) return null;
  try { return fs.readFileSync(PEM_PATH, "utf8"); } catch { return null; }
}

function writePrivatePem(pemText) {
  ensureAirDir();
  fs.writeFileSync(PEM_PATH, pemText, { encoding: "utf8" });
  chmod600(PEM_PATH);
  return true;
}

function findLatestBackupTxt() {
  ensureAirDir();
  try {
    const files = fs.readdirSync(AIR_DIR)
      .filter((n) => /^密钥对-正式生成-.*\.txt$/.test(n))
      .map((n) => {
        const p = path.join(AIR_DIR, n);
        try { return { name: n, path: p, mtime: fs.statSync(p).mtimeMs }; } catch { return null; }
      })
      .filter(Boolean)
      .sort((a, b) => b.mtime - a.mtime);
    return files[0] ?? null;
  } catch { return null; }
}

function extractPubHexFromBackupTxt(txt) {
  const m = txt.match(/Public Key Hex.*\(32 Byte \/ 64 Hex\):[\s\S]{0,40}?([0-9a-f]{64})/m);
  return m ? m[1] : null;
}

/* ---------- 状态：拉黑 / 频控 / 历史 / 一次性下载 ---------- */

/** @type {Map<string, {fail:number, until:number}>} */
const AUTH_FAIL = new Map();
/** @type {Map<string, number[]>} */
const RATE_BUCKETS = new Map();
/** @type {Array<any>} */
const ISSUE_HISTORY = [];
const ISSUE_HISTORY_MAX = 200;
/** @type {Map<string, {buf:Buffer, filename:string, createdAt:number, consumed:boolean}>} */
const DOWNLOAD_STASH = new Map();
const DOWNLOAD_MAX_AGE_MS = 5 * 60 * 1000;
export const _DEBUG_MAPS = { AUTH_FAIL, RATE_BUCKETS, ISSUE_HISTORY, DOWNLOAD_STASH };

function cleanupRateBucket(ip, now, limitPerMin = 10) {
  const arr = RATE_BUCKETS.get(ip) ?? [];
  const cutoff = now - 60 * 1000;
  const fresh = arr.filter((t) => t > cutoff);
  RATE_BUCKETS.set(ip, fresh);
  if (fresh.length >= limitPerMin) return { allowed: false, remaining: 0 };
  return { allowed: true, remaining: limitPerMin - fresh.length - 1 };
}
function bumpRateBucket(ip, now) {
  const arr = RATE_BUCKETS.get(ip) ?? [];
  arr.push(now);
  RATE_BUCKETS.set(ip, arr);
}
function checkAuthFailBlacklist(ip, now) {
  const rec = AUTH_FAIL.get(ip);
  if (!rec) return { blocked: false };
  if (rec.until === 0) return { blocked: false }; // 尚未拉黑，仅计数中，保留计数不删除
  if (rec.until > now) return { blocked: true, until: rec.until };
  // 拉黑已经过期，清除整个计数（包括 fail）
  AUTH_FAIL.delete(ip);
  return { blocked: false };
}
function recordAuthFail(ip, now, lockMs = 5 * 60 * 1000) {
  const rec = AUTH_FAIL.get(ip) ?? { fail: 0, until: 0 };
  rec.fail += 1;
  if (rec.fail >= 3) rec.until = now + lockMs;
  AUTH_FAIL.set(ip, rec);
  return rec;
}
function resetAuthFail(ip) { AUTH_FAIL.delete(ip); }

function pushHistory(item) {
  ISSUE_HISTORY.unshift(item);
  if (ISSUE_HISTORY.length > ISSUE_HISTORY_MAX) ISSUE_HISTORY.length = ISSUE_HISTORY_MAX;
}

function stashDownload(filename, buf) {
  // 一次性下载 token：纯 32 字节 hex，URL 安全；文件名存到 record（防中文编码不一致问题）
  const tokenKey = crypto.randomBytes(32).toString("hex");
  DOWNLOAD_STASH.set(tokenKey, { buf, filename, createdAt: Date.now(), consumed: false });
  return `/api/keypair/download/${tokenKey}`;
}
function consumeDownload(key) {
  const rec = DOWNLOAD_STASH.get(key);
  if (!rec) return null;
  if (Date.now() - rec.createdAt > DOWNLOAD_MAX_AGE_MS) { DOWNLOAD_STASH.delete(key); return null; }
  if (rec.consumed) return null;
  rec.consumed = true;
  DOWNLOAD_STASH.delete(key);
  return rec;
}
// 定期清理 5 分钟前的 stash
setInterval(() => {
  const cutoff = Date.now() - DOWNLOAD_MAX_AGE_MS;
  for (const [k, v] of DOWNLOAD_STASH) if (v.createdAt < cutoff) DOWNLOAD_STASH.delete(k);
}, 60 * 1000).unref?.();

/* ---------- 解析请求体 ---------- */

function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("PAYLOAD_TOO_LARGE")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseJsonBody(buf) {
  try {
    const s = buf.toString("utf8");
    if (!s) return { ok: false };
    return { ok: true, value: JSON.parse(s) };
  } catch { return { ok: false }; }
}

/** 极简 multipart/form-data 解析，仅支持一个名为 "file" 的 PEM 字段 + 其他文本字段。 */
function parseMultipart(body, boundary) {
  const result = { fields: {}, file: null };
  const delim = Buffer.from(`--${boundary}`);
  const end = Buffer.from(`--${boundary}--`);
  let i = 0;
  while (i < body.length) {
    const dIdx = indexOfBuffer(body, delim, i);
    if (dIdx < 0) break;
    const start = dIdx + delim.length;
    // 跳过 \r\n
    let partStart = start;
    if (body[partStart] === 0x0d && body[partStart + 1] === 0x0a) partStart += 2;
    const endIdx = indexOfBuffer(body, delim, partStart);
    if (endIdx < 0) break;
    let partEnd = endIdx;
    if (body[partEnd - 2] === 0x0d && body[partEnd - 1] === 0x0a) partEnd -= 2;
    const part = body.subarray(partStart, partEnd);
    const headerEnd = indexOfBuffer(part, Buffer.from("\r\n\r\n"));
    if (headerEnd < 0) { i = endIdx; continue; }
    const header = part.subarray(0, headerEnd).toString("utf8");
    const content = part.subarray(headerEnd + 4);
    const cdMatch = header.match(/Content-Disposition:\s*form-data;\s*name="([^"]+)"(?:;\s*filename="([^"]+)")?/i);
    if (cdMatch) {
      const name = cdMatch[1];
      const filename = cdMatch[2];
      if (filename) result.file = { filename, content };
      else result.fields[name] = content.toString("utf8");
    }
    if (body.subarray(endIdx, endIdx + end.length).equals(end)) break;
    i = endIdx;
  }
  return result;
}

function indexOfBuffer(buf, needle, from = 0) {
  if (needle.length === 0) return -1;
  for (let i = from; i <= buf.length - needle.length; i++) {
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (buf[i + j] !== needle[j]) { match = false; break; }
    }
    if (match) return i;
  }
  return -1;
}

/* ---------- 输出工具 ---------- */

function setCorsSafeHeaders(res, port) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none';`);
  res.setHeader(`X-License-Web-Port`, String(port));
}

function sendJson(res, status, obj, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(obj), "utf8");
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    ...extraHeaders,
  };
  res.writeHead(status, headers);
  res.end(body);
}

function sendText(res, status, text, mime = "text/plain; charset=utf-8") {
  const body = Buffer.from(text, "utf8");
  res.writeHead(status, { "Content-Type": mime, "Content-Length": body.length });
  res.end(body);
}

function sendBuffer(res, status, buf, mime, extraHeaders = {}) {
  res.writeHead(status, { "Content-Type": mime, "Content-Length": buf.length, ...extraHeaders });
  res.end(buf);
}

/* ---------- Cookie 会话（HttpOnly，仅用于 /api/auth/login 登录流程） ---------- */

const COOKIE_NAME = "AT_LICENSE_SESS";
/** @type {Map<string, number>} */
const SESSIONS = new Map();
setInterval(() => {
  const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
  for (const [k, v] of SESSIONS) if (v < cutoff) SESSIONS.delete(k);
}, 3600 * 1000).unref?.();

function parseCookieHeader(cookieHeader = "") {
  const out = {};
  for (const pair of cookieHeader.split(";")) {
    const [k, ...rest] = pair.trim().split("=");
    if (!k) continue;
    out[k.trim()] = rest.join("=").trim();
  }
  return out;
}
function createSessionCookie() {
  const sid = crypto.randomBytes(24).toString("hex");
  SESSIONS.set(sid, Date.now());
  return `${COOKIE_NAME}=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${30 * 24 * 3600}`;
}
function verifySessionCookie(cookieHeader) {
  const c = parseCookieHeader(cookieHeader)[COOKIE_NAME];
  if (!c) return false;
  return SESSIONS.has(c);
}

/* ---------- 鉴权中间件 ---------- */

function extractBearerToken(req) {
  const h = req.headers["authorization"] || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  if (m) return m[1].trim();
  const cookieToken = parseCookieHeader(req.headers.cookie || "")["AT_LICENSE_TOKEN"];
  if (cookieToken) return cookieToken;
  return "";
}

/**
 * 鉴权：TOKEN 正确 / 或 已登录 session cookie。
 * 返回 { ok }  或  { ok:false, failCode:"NO_TOKEN"|"BAD_TOKEN" }
 */
function authCheck(req, expectToken) {
  const bearer = extractBearerToken(req);
  const cookieMap = parseCookieHeader(req.headers.cookie || "");
  const cookieToken = cookieMap["AT_LICENSE_TOKEN"];
  const sessOk = verifySessionCookie(req.headers.cookie || "");
  const bearerExists = !!bearer;
  const cookieTokenExists = !!cookieToken;
  const sessExists = !!cookieMap["AT_LICENSE_SESSION"];
  const hasAnyToken = bearerExists || cookieTokenExists || sessExists;
  const expectNorm = normalizeToken(expectToken);

  if (sessOk) return { ok: true };
  if (bearer && normalizeToken(bearer) === expectNorm) return { ok: true };
  if (cookieToken && normalizeToken(cookieToken) === expectNorm) return { ok: true };

  if (!hasAnyToken) return { ok: false, failCode: "NO_TOKEN" };
  return { ok: false, failCode: "BAD_TOKEN" };
}

/**
 * 写操作二次检查：CSRF Header + Referer/Origin
 */
function csrfCheck(req, deployIps, port) {
  const xrw = req.headers["x-requested-with"];
  if (!xrw || String(xrw).toLowerCase() !== "xmlhttprequest") return false;
  return refererAllowed(req.headers.referer, req.headers.origin, deployIps, port);
}

/* ---------- 路由处理 ---------- */

/**
 * @param {ServerOptions} opts
 */
export function createServer(opts) {
  const port = opts.port;
  const expectToken = opts.accessToken;
  const deployIps = opts.deployIps;
  const allowSubnets = opts.allowSubnets ?? [];

  const server = http.createServer(async (req, res) => {
    setCorsSafeHeaders(res, port);
    const now = Date.now();
    const sourceIpRaw = req.socket.remoteAddress || "";
    const sourceIp = normalizeIp(sourceIpRaw);
    const ua = req.headers["user-agent"] || "";

    // 1) 子网白名单（如果配置）
    if (allowSubnets.length > 0 && !isLoopback(sourceIp) && !ipInSubnets(sourceIp, allowSubnets)) {
      appendAudit({ source_ip: sourceIp, ua, action: "subnet_block", result: "fail", fail_reason: `SUBNET_DENIED` });
      return sendJson(res, 403, { ok: false, error: "SUBNET_DENIED", detail: "当前 IP 段不在允许列表" });
    }

    // 2) 口令错误拉黑
    const bl = checkAuthFailBlacklist(sourceIp, now);
    if (bl.blocked) {
      appendAudit({ source_ip: sourceIp, ua, action: "auth_fail_blacklist", result: "blacklisted", fail_reason: "AUTH_FAIL_BLACKLIST" });
      return sendJson(res, 403, { ok: false, error: "BLACKLISTED", code: "BLACKLISTED", detail: `拉黑至 ${new Date(bl.until).toLocaleString()}（口令错误 3 次）` });
    }

    const parsed = url.parse(req.url || "/", true);
    const pathname = parsed.pathname || "/";
    const method = (req.method || "GET").toUpperCase();

    // 3) 静态资源
    if (method === "GET" && !pathname.startsWith("/api/")) {
      const file = pathname === "/" ? "/index.html" : pathname;
      const abs = path.join(WEB_DIR, file);
      if (!abs.startsWith(WEB_DIR)) return sendJson(res, 403, { ok: false, error: "PATH_TRAVERSAL" });
      try {
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return sendText(res, 404, "Not Found");
        const ext = path.extname(abs).toLowerCase();
        const mime = MIME[ext] || "application/octet-stream";
        const buf = fs.readFileSync(abs);
        return sendBuffer(res, 200, buf, mime, { "Cache-Control": "no-cache" });
      } catch (e) {
        return sendText(res, 500, "Server Error: " + e.message);
      }
    }

    // 4) 鉴权：除 /api/auth/login 外全部需要 TOKEN/session
    const isApi = pathname.startsWith("/api/");
    const isAuthLogin = pathname === "/api/auth/login" && method === "POST";
    if (isApi && !isAuthLogin) {
      const a = authCheck(req, expectToken);
      if (!a.ok) {
        const rec = recordAuthFail(sourceIp, now);
        const failCode = a.failCode === "NO_TOKEN" ? "NO_TOKEN" : "BAD_TOKEN";
        const failReasonCN = failCode === "NO_TOKEN" ? "请输入访问口令" : "访问口令错误";
        appendAudit({ source_ip: sourceIp, ua, action: "auth_fail", result: "auth_fail", fail_reason: failCode });
        if (rec.fail >= 3) {
          appendAudit({ source_ip: sourceIp, ua, action: "auth_fail_blacklist", result: "blacklisted", fail_reason: failCode });
          return sendJson(res, 403, { ok: false, error: "BLACKLISTED", code: "BLACKLISTED", detail: `拉黑至 ${new Date(rec.until).toLocaleString()}（口令错误 3 次）` });
        }
        return sendJson(res, 401, { ok: false, error: "UNAUTHORIZED", code: failCode, detail: failReasonCN, failCount: rec.fail });
      }
      resetAuthFail(sourceIp);
    }

    // 5) 路由分发
    try {
      return await route({ req, res, parsed, method, pathname, sourceIp, ua, now, opts, expectToken, deployIps, port });
    } catch (e) {
      process.stderr.write(`[license-web] 处理 ${method} ${pathname} 异常: ${e.stack || e.message}\n`);
      return sendJson(res, 500, { ok: false, error: "INTERNAL_ERROR", detail: e.message });
    }
  });

  return server;
}

/* ---------- 具体路由实现 ---------- */

async function route(ctx) {
  const { req, res, method, pathname, sourceIp, ua, now, opts, expectToken, deployIps, port, parsed } = ctx;

  /* ---------- 登录 ---------- */
  if (pathname === "/api/auth/login" && method === "POST") {
    const bodyBuf = await readBody(req);
    const p = parseJsonBody(bodyBuf);
    const token = p.ok ? String(p.value?.token || "") : "";
    const expectNorm = normalizeToken(expectToken);
    const tokenNorm = normalizeToken(token);
    if (tokenNorm && tokenNorm === expectNorm) {
      resetAuthFail(sourceIp);
      // 写两种：session cookie + 可选记忆 token cookie（非 HttpOnly，localStorage 也行；cookie 防丢失）
      const cookie1 = createSessionCookie();
      // 保存规范化后的 token，避免 cookie 中带横杠空格等造成后续比较歧义
      const canonicalToken = expectToken || tokenNorm;
      const cookie2 = `AT_LICENSE_TOKEN=${encodeURIComponent(canonicalToken)}; Path=/; SameSite=Strict; Max-Age=${30 * 24 * 3600}`;
      appendAudit({ source_ip: sourceIp, ua, action: "auth_login", result: "success" });
      return sendJson(res, 200, { ok: true, issued: tsISO(), expires: tsISO(new Date(now + 30 * 24 * 3600 * 1000)) }, { "Set-Cookie": [cookie1, cookie2] });
    }
    const rec = recordAuthFail(sourceIp, now);
    const block = rec.fail >= 3;
    appendAudit({ source_ip: sourceIp, ua, action: block ? "auth_fail_blacklist" : "auth_fail", result: block ? "blacklisted" : "auth_fail", fail_reason: "TOKEN_MISMATCH" });
    if (block) {
      return sendJson(res, 403, { ok: false, error: "BLACKLISTED", code: "BLACKLISTED", detail: `拉黑至 ${new Date(rec.until).toLocaleString()}（口令错误 3 次）` });
    }
    return sendJson(res, 401, { ok: false, error: "TOKEN_MISMATCH", code: "BAD_TOKEN", failCount: rec.fail });
  }

  /* ---------- 本机权限位检测 + 状态 ---------- */
  if (pathname === "/api/status" && method === "GET") {
    const pem = pemStat();
    const backup = findLatestBackupTxt();
    let publicKeyHex = "";
    if (backup) {
      try {
        const txt = fs.readFileSync(backup.path, "utf8");
        publicKeyHex = extractPubHexFromBackupTxt(txt) || "";
      } catch {}
    }
    const canAccessKeyTools = isLoopback(sourceIp);
    return sendJson(res, 200, {
      hasPrivateKey: pem.exists,
      pemInfo: pem,
      publicKeyHex,
      latestBackupTxt: backup?.name ?? "",
      deployIps,
      canAccessKeyTools,
      serverStartedAt: process.env.AT_LICENSE_STARTED_AT || "",
    });
  }

  /* ---------- 签发激活码（内网通用 + 频控 + CSRF + 二次确认） ---------- */
  if (pathname === "/api/issue" && method === "POST") {
    if (!csrfCheck(req, deployIps, port)) return sendJson(res, 403, { ok: false, error: "CSRF_REFERER", detail: "非法来源，请从 Web 界面操作" });
    const rate = cleanupRateBucket(sourceIp, now, 10);
    if (!rate.allowed) {
      appendAudit({ source_ip: sourceIp, ua, action: "issue", result: "rate_limited", fail_reason: "RATE_LIMIT_10_PER_MIN" });
      return sendJson(res, 429, { ok: false, error: "RATE_LIMITED", detail: "同一 IP 最多签发 10 次/分钟" });
    }
    const bodyBuf = await readBody(req);
    const p = parseJsonBody(bodyBuf);
    if (!p.ok) return sendJson(res, 400, { ok: false, error: "BAD_BODY" });
    const { machineId: rawId, confirm } = p.value || {};
    if (!confirm) return sendJson(res, 400, { ok: false, error: "NEED_CONFIRM", detail: "请在弹窗中确认签发" });
    const pem = readPrivatePem();
    if (!pem) return sendJson(res, 409, { ok: false, error: "NO_PRIVATE_KEY", detail: "未检测到私钥 PEM 文件，请使用部署机本机进入【密钥工具】上传或生成" });
    let issued;
    try {
      issued = core.issueLicenseKey(String(rawId || ""), pem, { issueAt: Math.floor(now / 1000) });
    } catch (e) {
      appendAudit({ source_ip: sourceIp, ua, action: "issue", result: "fail", fail_reason: e.message });
      return sendJson(res, 400, { ok: false, error: "BAD_MACHINE_ID", detail: e.message });
    }
    bumpRateBucket(sourceIp, now);
    const tail8 = issued.licenseKey.slice(-8);
    appendAudit({
      source_ip: sourceIp, ua, action: "issue",
      machine_id_normalized: issued.machineId, machine_id_display: issued.machineIdDisplay,
      license_key_tail_8: tail8, version: issued.version, result: "success",
    });
    pushHistory({
      ts: tsISO(), tsUnix: Math.floor(now / 1000), sourceIp,
      machineIdDisplay: issued.machineIdDisplay, licenseKeyTail8: tail8,
      licenseKeyLen: issued.licenseKey.length,
      licenseKeyDisplay: issued.licenseKeyDisplay,
      issueAt: issued.issueAt,
      uaTail: ua.length > 40 ? ua.slice(0, 40) + "…" : ua,
    });
    return sendJson(res, 200, {
      ok: true,
      machineId: issued.machineId,
      machineIdDisplay: issued.machineIdDisplay,
      issueAt: issued.issueAt,
      issueAtISO: tsISO(new Date(issued.issueAt * 1000)),
      licenseKey: issued.licenseKey,
      licenseKeyDisplay: issued.licenseKeyDisplay,
      version: issued.version,
    });
  }

  /* ---------- 校验激活码（内网通用） ---------- */
  if (pathname === "/api/verify" && method === "POST") {
    const bodyBuf = await readBody(req);
    const p = parseJsonBody(bodyBuf);
    if (!p.ok) return sendJson(res, 400, { ok: false, error: "BAD_BODY" });
    const { licenseKey, machineId, publicKeyHex } = p.value || {};
    if (!licenseKey || !machineId || !publicKeyHex) return sendJson(res, 400, { ok: false, error: "BAD_BODY", detail: "缺少激活码 / 机器码 / 公钥 Hex" });
    const r = core.verifyLicenseKey(String(licenseKey), core.normalizeMachineId(String(machineId)), String(publicKeyHex));
    const reasonCn = r.reason ? (core.VERIFY_REASON_CN[r.reason] || r.reason) : "";
    appendAudit({
      source_ip: sourceIp, ua, action: "verify",
      machine_id_normalized: core.normalizeMachineId(String(machineId)),
      machine_id_display: core.formatMachineDisplay(String(machineId)),
      license_key_tail_8: String(licenseKey).toUpperCase().replace(/[^A-Z2-7]/g, "").slice(-8),
      result: r.ok ? "success" : "fail", fail_reason: r.reason || "",
    });
    return sendJson(res, 200, {
      ok: r.ok, reason: r.reason, reasonCn,
      payload: r.payload ? { version: r.payload.version, issueAt: r.payload.issueAt, issueAtISO: tsISO(new Date(r.payload.issueAt * 1000)) } : null,
    });
  }

  /* ---------- 以下全部：仅限本机 127.0.0.1 ---------- */
  const LOCALHOST_ONLY_ERROR = { ok: false, error: "LOCALHOST_ONLY", detail: "该接口仅限部署机本机 127.0.0.1 访问" };
  function enforceLocalhost() {
    if (!isLoopback(sourceIp)) {
      appendAudit({ source_ip: sourceIp, ua, action: "localhost_only_blocked", result: "fail", fail_reason: `PATH=${method}:${pathname}` });
      sendJson(res, 403, LOCALHOST_ONLY_ERROR);
      return false;
    }
    return true;
  }
  function requireAdminTokenRecheck(tokenRecheck) {
    if (!tokenRecheck || String(tokenRecheck) !== expectToken) {
      appendAudit({ source_ip: sourceIp, ua, action: "admin_recheck_fail", result: "fail", fail_reason: "ADMIN_RECHECK_MISMATCH", });
      sendJson(res, 403, { ok: false, error: "ADMIN_RECHECK_MISMATCH", detail: "高风险操作需要再次输入访问口令" });
      return false;
    }
    return true;
  }

  if (!enforceLocalhost()) return;

  /* ---------- 生成新密钥对（一生一次；需 CSRF + 重校验口令） ---------- */
  if (pathname === "/api/keypair/generate" && method === "POST") {
    if (!csrfCheck(req, deployIps, port)) return sendJson(res, 403, { ok: false, error: "CSRF_REFERER" });
    const bodyBuf = await readBody(req);
    const p = parseJsonBody(bodyBuf);
    if (!p.ok) return sendJson(res, 400, { ok: false, error: "BAD_BODY" });
    const v = p.value || {};
    if (!(v.confirmStep1 && v.confirmStep2 && v.confirmPrint)) return sendJson(res, 400, { ok: false, error: "NEED_MULTI_CONFIRM", detail: "请完成 3 次确认" });
    if (!requireAdminTokenRecheck(v.adminTokenRecheck)) return;
    ensureAirDir();
    const kp = core.generateKeypair();
    const parts = Array.from(kp.publicKeyHex).map((c) => `"${c}"`).join(", ");
    const ts = tsYYYYMMDDHHMMSS();
    const txt = [
      "",
      "========== Ed25519 Key Pair Generated ==========",
      "",
      "Public Key (PEM, 保存备用）:",
      kp.publicKey.trim(),
      "",
      "Private Key (PEM, 绝密！仅保存在运营同事本地 & 打印备份，永不进代码):",
      kp.privateKey.trim(),
      "",
      "Public Key Hex (32 Byte / 64 Hex):",
      "   " + kp.publicKeyHex,
      "",
      "把上面 publicKeyHex 以字符数组形式写入以下两处常量：",
      "  apps/api/src/shared/license.ts  → PUBLIC_KEY_HEX_PARTS = [" + parts + "]",
      "  apps/web/src/constants/license.ts → PUBLIC_KEY_HEX_PARTS = [" + parts + "]",
      "",
      "⚠️  不要把上面 Private Key PEM 内容贴回任何代码，请另存为 PEM 文件并设置 chmod 600。",
      "💾 建议默认保存路径：~/.airtone/license-keygen-private.pem",
      "",
    ].join("\n");
    const txtBuf = Buffer.from(txt, "utf8");
    // 写入 PEM + 备份 txt
    writePrivatePem(kp.privateKey);
    const backupName = `密钥对-正式生成-${ts}.txt`;
    const backupPath = path.join(AIR_DIR, backupName);
    fs.writeFileSync(backupPath, txtBuf, { encoding: "utf8" });
    chmod600(backupPath);
    const downloadUrl = stashDownload(backupName, txtBuf);
    appendAudit({ source_ip: sourceIp, ua, action: "keypair_generate", result: "success", fail_reason: backupName });
    return sendJson(res, 200, {
      ok: true,
      publicKeyHex: kp.publicKeyHex,
      tsCode: `const LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS = [${parts}];`,
      backupTxtFilename: backupName,
      backupTxtDownloadUrl: downloadUrl,
      pemWritten: true,
    });
  }

  /* ---------- 下载备份 txt（一次性，消耗即失效） ---------- */
  if (pathname.startsWith("/api/keypair/download/") && method === "GET") {
    const key = pathname.slice("/api/keypair/download/".length);
    const rec = consumeDownload(key);
    if (!rec) return sendJson(res, 404, { ok: false, error: "DOWNLOAD_NOT_FOUND", detail: "下载链接已失效或已被使用" });
    appendAudit({ source_ip: sourceIp, ua, action: "keypair_download", result: "success", fail_reason: rec.filename });
    return sendBuffer(res, 200, rec.buf, "text/plain; charset=utf-8", {
      "Content-Disposition": `attachment; filename="${encodeURIComponent(rec.filename)}"`,
    });
  }

  /* ---------- 公钥 → TypeScript 数组 ---------- */
  if (pathname === "/api/keypair/format-ts" && method === "GET") {
    const hex = String(parsed.query.hex || "").trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(hex)) return sendJson(res, 400, { ok: false, error: "BAD_HEX", detail: "公钥 Hex 必须是 64 位" });
    const parts = Array.from(hex).map((c) => `"${c}"`).join(", ");
    const buf = Buffer.from(hex, "hex");
    const tsArray = [];
    for (let i = 0; i < 8; i++) {
      const row = [];
      for (let j = 0; j < 4; j++) row.push(buf[i * 4 + j]);
      tsArray.push(row);
    }
    return sendJson(res, 200, { ok: true, tsCode: `const LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS = [${parts}];`, tsArray, publicKeyHex: hex });
  }

  /* ---------- 闭环自测 ---------- */
  if (pathname === "/api/self-test" && method === "POST") {
    if (!csrfCheck(req, deployIps, port)) return sendJson(res, 403, { ok: false, error: "CSRF_REFERER" });
    const logLines = [];
    const pem = readPrivatePem();
    if (!pem) {
      return sendJson(res, 200, {
        ok: true, machineId: "", issueOk: false, verifyOk: false, allOk: false, allPass: false,
        logLines: ["❌ 未检测到私钥 PEM，请先生成或上传私钥"],
      });
    }
    const backup = findLatestBackupTxt();
    let pubHex = "";
    if (backup) try { pubHex = extractPubHexFromBackupTxt(fs.readFileSync(backup.path, "utf8")) || ""; } catch {}
    if (!pubHex) {
      const pemLines = [];
      let inPub = false;
      for (const l of (backup ? "" : "").split(/\r?\n/)) {}
    }
    if (!pubHex) {
      logLines.push("⚠️  未找到正式密钥备份 txt（密钥对-正式生成-*.txt），公钥 Hex 无法读取。请先使用【B2 生成新密钥对】后再执行自测。");
      const mid = core.computeMachineId();
      return sendJson(res, 200, {
        ok: true, machineId: mid, issueOk: false, verifyOk: false, allOk: false, allPass: false,
        logLines: ["本机机器码: " + mid, ...logLines],
      });
    }
    const mid = core.computeMachineId();
    logLines.push(`本机机器码: ${core.formatMachineDisplay(mid)}`);
    let issueOk = false, verifyOk = false, compact = "";
    try {
      const issued = core.issueLicenseKey(mid, pem);
      compact = issued.licenseKey;
      issueOk = issued.licenseKey.length === 132;
      logLines.push(`签发成功: ${issued.licenseKey.slice(0, 24)}…${issued.licenseKey.slice(-8)} (${issued.licenseKey.length} chars)`);
    } catch (e) {
      logLines.push(`签发失败: ${e.message}`);
    }
    if (issueOk) {
      const v = core.verifyLicenseKey(compact, mid, pubHex);
      verifyOk = v.ok;
      logLines.push(`校验结果: ok=${v.ok} reason=${v.reason || "OK"}`);
    }
    const allOk = issueOk && verifyOk;
    appendAudit({ source_ip: sourceIp, ua, action: "self_test", result: allOk ? "success" : "fail", fail_reason: allOk ? "" : "SELF_TEST_FAILED" });
    return sendJson(res, 200, { ok: true, machineId: mid, issueOk, verifyOk, allOk, allPass: allOk, logLines });
  }

  /* ---------- PEM 上传（多部件表单，需 TOKEN 重校验 + CSRF） ---------- */
  if (pathname === "/api/pem/upload" && method === "POST") {
    if (!csrfCheck(req, deployIps, port)) return sendJson(res, 403, { ok: false, error: "CSRF_REFERER" });
    const contentType = req.headers["content-type"] || "";
    const bMatch = contentType.match(/boundary=(.+)$/);
    if (!bMatch) return sendJson(res, 400, { ok: false, error: "BAD_CONTENT_TYPE", detail: "必须是 multipart/form-data" });
    const boundary = bMatch[1];
    const bodyBuf = await readBody(req, 2 * 1024 * 1024);
    const parts = parseMultipart(bodyBuf, boundary);
    if (!requireAdminTokenRecheck(parts.fields.adminTokenRecheck)) return;
    if (!parts.file) return sendJson(res, 400, { ok: false, error: "NO_FILE", detail: "请选择 PEM 文件" });
    const txt = parts.file.content.toString("utf8");
    if (!txt.includes("-----BEGIN PRIVATE KEY-----") || !txt.includes("-----END PRIVATE KEY-----")) {
      appendAudit({ source_ip: sourceIp, ua, action: "pem_upload", result: "fail", fail_reason: "PEM_INVALID_FORMAT" });
      return sendJson(res, 400, { ok: false, error: "PEM_INVALID", detail: "文件里没有找到 Ed25519 私钥（BEGIN/END PRIVATE KEY）" });
    }
    ensureAirDir();
    fs.writeFileSync(PEM_PATH, txt, { encoding: "utf8" });
    chmod600(PEM_PATH);
    const info = pemStat();
    appendAudit({ source_ip: sourceIp, ua, action: "pem_upload", result: "success" });
    return sendJson(res, 200, { ok: true, pemWritten: true, chmodOk: true, pemInfo: info });
  }

  /* ---------- 最近签发历史（服务端内存） ---------- */
  if (pathname === "/api/history/recent" && method === "GET") {
    return sendJson(res, 200, { ok: true, items: ISSUE_HISTORY.slice(0, 200) });
  }

  /* ---------- 下载今日审计 CSV（本机 + TOKEN 重校验） ---------- */
  if (pathname === "/api/audit/today-csv" && method === "GET") {
    const recheck = String(parsed.query.recheck || "");
    if (!requireAdminTokenRecheck(recheck)) return;
    const buf = getTodayAuditCsvBuffer();
    const fn = path.basename(getTodayAuditCsvPath());
    appendAudit({ source_ip: sourceIp, ua, action: "audit_today_csv_download", result: "success", fail_reason: fn });
    return sendBuffer(res, 200, buf, "text/csv; charset=utf-8", {
      "Content-Disposition": `attachment; filename="${encodeURIComponent(fn)}"`,
    });
  }

  return sendJson(res, 404, { ok: false, error: "NOT_FOUND" });
}
