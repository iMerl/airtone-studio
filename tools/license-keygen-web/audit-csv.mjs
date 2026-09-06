/* ============================================================
 * AirTone Studio · License Web · Audit CSV
 * ------------------------------------------------------------
 * 审计日志落盘到 ~/.airtone/history/license-issue-YYYYMMDD.csv
 * 采用追加写入 + 字段转义（防止 CSV 注入）。
 * ============================================================ */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

const PLATFORM = os.platform();
const ENV_AIR_DIR = process.env.LICENSE_AIR_DIR ? path.resolve(process.env.LICENSE_AIR_DIR) : "";
const AIR_DIR = ENV_AIR_DIR || (PLATFORM === "win32"
  ? path.join(process.env.USERPROFILE || os.homedir(), ".airtone")
  : path.join(os.homedir(), ".airtone"));
const HISTORY_DIR = path.join(AIR_DIR, "history");
export const _AIR_DIR = AIR_DIR;
export const _HISTORY_DIR = HISTORY_DIR;

const CSV_COLUMNS = [
  "issue_at_unix",
  "issue_at_iso",
  "source_ip",
  "operator_os_user_at_deploy",
  "ua",
  "action",
  "machine_id_normalized",
  "machine_id_display",
  "license_key_tail_8",
  "version",
  "result",
  "fail_reason",
];

const OPERATOR_USER = (() => {
  try { return os.userInfo?.()?.username || ""; } catch { return ""; }
})();

function ensureDir() {
  try {
    if (!fs.existsSync(AIR_DIR)) {
      fs.mkdirSync(AIR_DIR, { recursive: true });
      if (PLATFORM !== "win32") try { fs.chmodSync(AIR_DIR, 0o700); } catch {}
    }
    if (!fs.existsSync(HISTORY_DIR)) {
      fs.mkdirSync(HISTORY_DIR, { recursive: true });
      if (PLATFORM !== "win32") try { fs.chmodSync(HISTORY_DIR, 0o700); } catch {}
    }
  } catch (e) {
    process.stderr.write(`[license-web][audit] 目录初始化失败: ${e.message}\n`);
  }
}

function csvEscape(v) {
  if (v === undefined || v === null) return "";
  const s = String(v);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function pad2(n) { return String(n).padStart(2, "0"); }

function todayYYYYMMDD(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
}

function todayCsvPath() {
  return path.join(HISTORY_DIR, `license-issue-${todayYYYYMMDD()}.csv`);
}

let _lockWriting = false;
const _pending = [];

function flushPending() {
  if (_lockWriting || _pending.length === 0) return;
  _lockWriting = true;
  const rows = _pending.splice(0, _pending.length);
  setImmediate(() => {
    try {
      ensureDir();
      const p = todayCsvPath();
      const existed = fs.existsSync(p);
      let header = "";
      if (!existed) header = CSV_COLUMNS.join(",") + "\n";
      const body = rows.map((r) => CSV_COLUMNS.map((c) => csvEscape(r[c])).join(",")).join("\n") + "\n";
      fs.appendFileSync(p, header + body, { encoding: "utf8" });
      if (PLATFORM !== "win32") try { fs.chmodSync(p, 0o600); } catch {}
    } catch (e) {
      process.stderr.write(`[license-web][audit] 写入 CSV 失败: ${e.message}\n`);
    } finally {
      _lockWriting = false;
      if (_pending.length) flushPending();
    }
  });
}

/**
 * 追加审计日志。字段说明见方案文档 §2.5。
 * @param {Partial<Record<typeof CSV_COLUMNS[number], string|number>>} row
 */
export function appendAudit(row = {}) {
  const now = new Date();
  const fullRow = {
    issue_at_unix: Math.floor(now.getTime() / 1000),
    issue_at_iso: now.toISOString(),
    source_ip: row.source_ip ?? "",
    operator_os_user_at_deploy: OPERATOR_USER,
    ua: row.ua ?? "",
    action: row.action ?? "",
    machine_id_normalized: row.machine_id_normalized ?? "",
    machine_id_display: row.machine_id_display ?? "",
    license_key_tail_8: row.license_key_tail_8 ?? "",
    version: row.version ?? "",
    result: row.result ?? "",
    fail_reason: row.fail_reason ?? "",
  };
  _pending.push(fullRow);
  flushPending();
}

export function getTodayAuditCsvPath() {
  ensureDir();
  return todayCsvPath();
}

export function getTodayAuditCsvBuffer() {
  ensureDir();
  const p = todayCsvPath();
  if (!fs.existsSync(p)) return Buffer.from(CSV_COLUMNS.join(",") + "\n", "utf8");
  return fs.readFileSync(p);
}
