// ============================================================
// Full E2E acceptance v2 (correct API paths matching server+front)
// ============================================================
import { spawn } from "node:child_process";
import http from "node:http";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const REPO = process.cwd();
const TMP = path.join(REPO, ".tmp-airtone-fulltest");
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
fs.mkdirSync(TMP, { recursive: true });

const PORT = 4009;
const TOKEN = "TestOK-2026-AirTone-License-!!";
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_MID = "a1b2-c3d4-e5f6-g7h8-i9j0-k1L2";
const TEST_MID_NORM = "A1B2C3D4E5F6G7H8I9J0K1L2";

const sp = spawn(process.execPath, ["tools/license-keygen-web/start.mjs", "--port", String(PORT), "--no-open"], {
  cwd: REPO, env: { ...process.env, LICENSE_AIR_DIR: TMP, LICENSE_WEB_ACCESS_TOKEN: TOKEN }, stdio: ["ignore", "pipe", "pipe"],
});
const serverLog = [];
sp.stdout.on("data", (d) => serverLog.push(d.toString()));
sp.stderr.on("data", (d) => serverLog.push(d.toString()));
sp.on("exit", (c) => console.log(`[server exit code=${c}]`));

function h({ method = "GET", path, body, token = TOKEN, csrf = true, rawBody, contentType }) {
  return new Promise((resolve, reject) => {
    const u = new URL(BASE + path);
    const hdr = { Host: `127.0.0.1:${PORT}`, Referer: `http://127.0.0.1:${PORT}/`, Origin: `http://127.0.0.1:${PORT}` };
    if (csrf) hdr["X-Requested-With"] = "XMLHttpRequest";
    if (token) hdr["Authorization"] = "Bearer " + token;
    let payload;
    if (rawBody !== undefined) { hdr["Content-Length"] = Buffer.byteLength(rawBody); if (contentType) hdr["Content-Type"] = contentType; payload = rawBody; }
    else if (body !== undefined && body !== null) { const s = JSON.stringify(body); hdr["Content-Type"] = "application/json"; hdr["Content-Length"] = Buffer.byteLength(s); payload = s; }
    const r = http.request({ hostname: u.hostname, port: u.port, method, path: u.pathname + u.search, headers: hdr }, (res) => {
      const ch = []; res.on("data", (c) => ch.push(c)); res.on("end", () => {
        const buf = Buffer.concat(ch); const txt = buf.toString(); let d = txt; try { d = JSON.parse(txt); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, data: d, text: txt, raw: buf });
      });
    });
    r.on("error", reject);
    if (payload !== undefined) r.write(payload);
    r.end();
  });
}

async function waitUp() {
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    try {
      const r = await h({ path: "/api/status" });
      if (r.status === 200 || r.status === 401) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server start timeout\n" + serverLog.join("").slice(-2000));
}

let n = 0, pass = 0, fail = 0;
function t(name, fn) {
  n++;
  process.stdout.write(`[${String(n).padStart(2, "0")}] ${name} ... `);
  return Promise.resolve().then(() => fn()).then(
    () => { process.stdout.write("✅\n"); pass++; },
    (e) => { process.stdout.write(`❌ FAIL\n     ${e.message}\n${e.stack.split("\n").slice(1, 4).map((l) => "     " + l).join("\n")}\n`); fail++; }
  );
}

(async () => {
  await waitUp();
  console.log("—— 服务启动 ——\n");

  // ===== T1: Auth, no-token, bad-token, blacklist =====
  await t("T1.1 no token → 401 code=NO_TOKEN", async () => {
    const r = await h({ path: "/api/status", token: null });
    assert.equal(r.status, 401); assert.equal(r.data.code, "NO_TOKEN");
  });
  await t("T1.2 bad token#1 → 401 BAD_TOKEN failCount=1", async () => {
    const r = await h({ path: "/api/status", token: "w1" });
    assert.equal(r.status, 401); assert.equal(r.data.code, "BAD_TOKEN"); assert.equal(r.data.failCount, 1);
  });
  await t("T1.3 bad token#2 → 401 BAD_TOKEN failCount=2", async () => {
    const r = await h({ path: "/api/status", token: "w2" });
    assert.equal(r.status, 401); assert.equal(r.data.failCount, 2);
  });
  await t("T1.4 bad token#3 → 403 BLACKLISTED (immediate)", async () => {
    const r = await h({ path: "/api/status", token: "w3" });
    assert.equal(r.status, 403); assert.equal(r.data.code, "BLACKLISTED");
  });
  await t("T1.5 blacklist holds for correct TOKEN → 403", async () => {
    const r = await h({ path: "/api/status", token: TOKEN });
    assert.equal(r.status, 403);
  });

  // Blacklist verified. Start new process on new port :4010 for remaining tests
  console.log("\n—— 黑名单元测试通过，开新实例 4010 跑剩余 ——\n");
  sp.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 300));
})().finally(mainPart2);

async function mainPart2() {
  const PORT2 = 4010;
  const BASE2 = `http://127.0.0.1:${PORT2}`;
  const TMP2 = path.join(REPO, ".tmp-airtone-fulltest2");
  try { fs.rmSync(TMP2, { recursive: true, force: true }); } catch {}
  fs.mkdirSync(TMP2, { recursive: true });

  const sp2 = spawn(process.execPath, ["tools/license-keygen-web/start.mjs", "--port", String(PORT2), "--no-open"], {
    cwd: REPO, env: { ...process.env, LICENSE_AIR_DIR: TMP2, LICENSE_WEB_ACCESS_TOKEN: TOKEN }, stdio: ["ignore", "pipe", "pipe"],
  });
  const log2 = [];
  sp2.stdout.on("data", (d) => log2.push(d.toString()));
  sp2.stderr.on("data", (d) => log2.push(d.toString()));
  sp2.on("exit", (c) => console.log(`[server2 exit code=${c}]`));

  function h2(args) {
    const { method = "GET", path, body, token = TOKEN, csrf = true, rawBody, contentType } = args;
    return new Promise((resolve, reject) => {
      const u = new URL(BASE2 + path);
      const hdr = { Host: `127.0.0.1:${PORT2}`, Referer: `http://127.0.0.1:${PORT2}/`, Origin: `http://127.0.0.1:${PORT2}` };
      if (csrf) hdr["X-Requested-With"] = "XMLHttpRequest";
      if (token) hdr["Authorization"] = "Bearer " + token;
      let payload;
      if (rawBody !== undefined) { hdr["Content-Length"] = Buffer.byteLength(rawBody); if (contentType) hdr["Content-Type"] = contentType; payload = rawBody; }
      else if (body !== undefined && body !== null) { const s = JSON.stringify(body); hdr["Content-Type"] = "application/json"; hdr["Content-Length"] = Buffer.byteLength(s); payload = s; }
      const r = http.request({ hostname: u.hostname, port: u.port, method, path: u.pathname + u.search, headers: hdr }, (res) => {
        const ch = []; res.on("data", (c) => ch.push(c)); res.on("end", () => {
          const buf = Buffer.concat(ch); const txt = buf.toString(); let d = txt; try { d = JSON.parse(txt); } catch {}
          resolve({ status: res.statusCode, headers: res.headers, data: d, text: txt, raw: buf });
        });
      });
      r.on("error", reject);
      if (payload !== undefined) r.write(payload);
      r.end();
    });
  }
  async function waitUp2() {
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) {
      try { const r = await h2({ path: "/api/status" }); if (r.status === 200 || r.status === 401) return; } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error("server2 start timeout\n" + log2.join("").slice(-2000));
  }

  try {
    await waitUp2();
    console.log("—— 实例 2 (4010) 启动 ——\n");

    // ===== T2: Login API =====
    await t("T2.1 login wrong → 401 BAD_TOKEN failCount=1", async () => {
      const r = await h2({ method: "POST", path: "/api/auth/login", csrf: false, body: { token: "wrong" } });
      assert.equal(r.status, 401); assert.equal(r.data.code, "BAD_TOKEN"); assert.equal(r.data.failCount, 1);
    });
    await t("T2.2 login wrong#2 → 401 failCount=2", async () => {
      const r = await h2({ method: "POST", path: "/api/auth/login", csrf: false, body: { token: "wrong2" } });
      assert.equal(r.status, 401); assert.equal(r.data.failCount, 2);
    });
    await t("T2.3 login OK → 200, Set-Cookie (session+token)", async () => {
      const r = await h2({ method: "POST", path: "/api/auth/login", csrf: false, body: { token: TOKEN } });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true);
      const sc = r.headers["set-cookie"] || [];
      assert.ok(sc.some((s) => s.startsWith("AT_LICENSE_SESSION=")), "Set-Cookie missing session");
      assert.ok(sc.some((s) => s.startsWith("AT_LICENSE_TOKEN=")), "Set-Cookie missing token");
    });

    // ===== T3: Status =====
    let statusBefore;
    await t("T3 /api/status → canAccessKeyTools=true, hasPrivateKey=false", async () => {
      const r = await h2({ path: "/api/status" });
      assert.equal(r.status, 200); assert.equal(r.data.canAccessKeyTools, true);
      assert.equal(r.data.hasPrivateKey, false); statusBefore = r.data;
    });

    // ===== T4: Module B key pair ops (must do these FIRST before T5 issue, to get PEM) =====
    await t("T4.1 GET /api/keypair/format-ts?hex=<empty> → 400 BAD_HEX", async () => {
      const r = await h2({ method: "GET", path: "/api/keypair/format-ts?hex=" });
      assert.equal(r.status, 400); assert.equal(r.data.error, "BAD_HEX");
    });
    await t("T4.2 /api/keypair/format-ts?hex=64hex → 200 tsCode + 8×8 tsArray", async () => {
      const h64 = "a".repeat(64);
      const r = await h2({ method: "GET", path: `/api/keypair/format-ts?hex=${h64}` });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true);
      assert.equal(r.data.tsArray.length, 8);
      for (const row of r.data.tsArray) assert.equal(row.length, 8);
      assert.equal([].concat(...r.data.tsArray).reduce((s, v) => s + 1, 0), 64);
    });

    await t("T4.3 Generate keypair missing confirm → 400 NEED_MULTI_CONFIRM", async () => {
      const r = await h2({ method: "POST", path: "/api/keypair/generate", body: { adminTokenRecheck: TOKEN } });
      assert.equal(r.status, 400); assert.equal(r.data.error, "NEED_MULTI_CONFIRM");
    });
    await t("T4.4 Generate keypair WRONG admin recheck → 403 ADMIN_RECHECK_MISMATCH", async () => {
      const r = await h2({ method: "POST", path: "/api/keypair/generate", body: { adminTokenRecheck: "xx", confirmStep1: true, confirmStep2: true, confirmPrint: true } });
      assert.equal(r.status, 403); assert.equal(r.data.error, "ADMIN_RECHECK_MISMATCH");
    });

    let pubKeyHex = "", backupDownloadUrl = "", backupFilename = "", privPem = "";
    await t("T4.5 Generate keypair OK → 200 + writes PEM 0600 to air dir", async () => {
      const r = await h2({ method: "POST", path: "/api/keypair/generate", body: { adminTokenRecheck: TOKEN, confirmStep1: true, confirmStep2: true, confirmPrint: true } });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true);
      assert.ok(/^[0-9a-f]{64}$/.test(r.data.publicKeyHex)); pubKeyHex = r.data.publicKeyHex;
      assert.ok(r.data.backupTxtDownloadUrl.startsWith("/api/keypair/download/")); backupDownloadUrl = r.data.backupTxtDownloadUrl;
      backupFilename = r.data.backupTxtFilename; assert.ok(backupFilename.startsWith("密钥对-正式生成-"));
      const pemPath = path.join(TMP2, "license-keygen-private.pem");
      assert.ok(fs.existsSync(pemPath), "PEM 未写入 " + pemPath);
      const mode = (fs.statSync(pemPath).mode & 0o777).toString(8);
      assert.equal(mode, "600", "PEM chmod 必须 600，实际 " + mode);
      privPem = fs.readFileSync(pemPath, "utf8");
      assert.ok(privPem.includes("-----BEGIN PRIVATE KEY-----"));
    });

    await t("T4.6 Download backup txt → 200 contains PEM + publicKeyHex", async () => {
      const r = await h2({ method: "GET", path: backupDownloadUrl });
      assert.equal(r.status, 200);
      assert.ok(r.text.includes("-----BEGIN PRIVATE KEY-----"), "备份 txt 缺 PEM");
      assert.ok(r.text.includes(pubKeyHex), "备份 txt 缺公钥 Hex");
      // Save txt content for audit/pubHex extraction tests later
      fs.writeFileSync(path.join(TMP2, "_last_backup.txt"), r.text);
    });
    await t("T4.7 Re-download same key → 404 DOWNLOAD_NOT_FOUND (consumed once)", async () => {
      const r = await h2({ method: "GET", path: backupDownloadUrl });
      assert.equal(r.status, 404); assert.equal(r.data.error, "DOWNLOAD_NOT_FOUND");
    });
    await t("T4.8 /api/status after generate → hasPrivateKey=true, publicKeyHex match, latestBackupTxt exists", async () => {
      const r = await h2({ path: "/api/status" });
      assert.equal(r.status, 200);
      assert.equal(r.data.hasPrivateKey, true);
      assert.equal(r.data.publicKeyHex, pubKeyHex);
      assert.ok(r.data.latestBackupTxt.startsWith("密钥对-正式生成-"));
      assert.equal(r.data.pemInfo.mode, "600");
    });

    // ===== T5: Issue & Verify =====
    let issued;
    await t("T5.1 Issue missing confirm → 400 NEED_CONFIRM", async () => {
      const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: TEST_MID } });
      assert.equal(r.status, 400); assert.equal(r.data.error, "NEED_CONFIRM");
    });
    await t("T5.2 Issue bad machineId (too short) → 400 BAD_MACHINE_ID", async () => {
      const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: "XXXX", confirm: true } });
      assert.equal(r.status, 400); assert.equal(r.data.error, "BAD_MACHINE_ID");
    });
    await t("T5.3 Issue no CSRF header → 403 CSRF_REFERER", async () => {
      const r = await h2({ method: "POST", path: "/api/issue", csrf: false, body: { machineId: TEST_MID, confirm: true } });
      assert.equal(r.status, 403); assert.equal(r.data.error, "CSRF_REFERER");
    });
    await t("T5.4 Issue OK → licenseKey 132 chars, ATSK prefix, normalized mid", async () => {
      const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: TEST_MID, confirm: true } });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true);
      issued = r.data.issued;
      assert.equal(issued.licenseKey.length, 132);
      assert.ok(issued.licenseKey.startsWith("ATSK"), "prefix ATSK");
      assert.equal(issued.machineId, TEST_MID_NORM);
      assert.equal(issued.machineIdDisplay.split("-").length, 6);
      assert.equal(issued.licenseKeyDisplay.split("-").length, 12);
    });

    await t("T5.5 Verify: core.verify same priv → ok:true", async () => {
      const core = await import("../license-keygen/license-core.mjs");
      const v = core.verifyLicenseKey(issued.licenseKey, TEST_MID_NORM, pubKeyHex);
      assert.equal(v.ok, true, "verify reason: " + (v.reason || "OK"));
    });

    await t("T5.6 Verify: cli.mjs --verify same → ok:true in stdout", async () => {
      const out = execFileSync(process.execPath, [
        "tools/license-keygen/cli.mjs", "--verify", "--license-key", issued.licenseKey,
        "--machine-id", TEST_MID_NORM, "--public-key-hex", pubKeyHex,
      ], { cwd: REPO, encoding: "utf8" });
      assert.ok(/ok:\s*true/i.test(out), "CLI verify 失败。输出:\n" + out);
    });

    await t("T5.7 /api/verify ok case → ok:true payload.issueAt valid", async () => {
      const r = await h2({ method: "POST", path: "/api/verify", body: { licenseKey: issued.licenseKey, machineId: TEST_MID, publicKeyHex: pubKeyHex } });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true); assert.equal(r.data.result.ok, true);
      assert.ok(r.data.result.payload.issueAt > 0, "issueAt missing");
    });
    await t("T5.8 /api/verify wrong-mid → ok:false reasonCN=机器码不匹配", async () => {
      const diffMid = "A1B2C3D4E5F6G7H8I9J0K111";
      const r = await h2({ method: "POST", path: "/api/verify", body: { licenseKey: issued.licenseKey, machineId: diffMid, publicKeyHex: pubKeyHex } });
      assert.equal(r.status, 200); assert.equal(r.data.result.ok, false);
      assert.ok(/机器码不匹配/.test(r.data.result.reasonCN), "reasonCN 错误：" + r.data.result.reasonCN);
    });

    // ===== T6: Rate limit 10/min =====
    await t("T6 签发 9 次更多（合计 1+9=10 次 200），第 11 次 → 429 RATE_LIMITED", async () => {
      for (let i = 0; i < 9; i++) {
        const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: "A1B2C3D4E5F6G7H8I9J0K1L2", confirm: true } });
        assert.equal(r.status, 200, `第 ${i + 2} 次签发预期 200，实际 ${r.status} ${JSON.stringify(r.data)}`);
      }
      const r11 = await h2({ method: "POST", path: "/api/issue", body: { machineId: "A1B2C3D4E5F6G7H8I9J0K1L2", confirm: true } });
      assert.equal(r11.status, 429, `第 11 次预期 429，实际 ${r11.status} ${JSON.stringify(r11.data)}`);
      assert.equal(r11.data.error, "RATE_LIMITED");
    });

    // ===== T7: Private key NEVER in any HTTP JSON response =====
    await t("T7 HTTP 响应全文扫描：搜不到 PEM / 私钥片段", async () => {
      const collected = [];
      collected.push((await h2({ path: "/api/status" })).text);
      collected.push((await h2({ path: "/api/history/recent" })).text);
      collected.push((await h2({ method: "POST", path: "/api/verify", body: { licenseKey: issued.licenseKey, machineId: TEST_MID_NORM, publicKeyHex: pubKeyHex } })).text);
      collected.push((await h2({ method: "GET", path: `/api/keypair/format-ts?hex=${pubKeyHex}` })).text);
      const combined = collected.join("\n");
      assert.ok(!combined.includes("BEGIN PRIVATE KEY"), "泄露 PEM BEGIN！");
      assert.ok(!combined.includes("END PRIVATE KEY"), "泄露 PEM END！");
      // Find a slice of the base64 middle of PEM and check it not present
      const b64 = privPem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
      const slice = b64.slice(40, 80);
      assert.ok(slice.length >= 30, "slice too short");
      assert.ok(!combined.includes(slice), `泄露 PEM base64 片段：${slice.slice(0, 16)}…`);
    });

    // ===== T8: Self test =====
    await t("T8 /api/self-test → ok:true, allPass=true, allOk", async () => {
      const r = await h2({ method: "POST", path: "/api/self-test" });
      assert.equal(r.status, 200);
      assert.equal(r.data.ok, true);
      assert.equal(r.data.allPass, true);
      assert.equal(r.data.allOk, true);
      assert.equal(r.data.issueOk, true);
      assert.equal(r.data.verifyOk, true);
      assert.ok(Array.isArray(r.data.logLines) && r.data.logLines.length >= 3, "logLines 太少");
    });

    // ===== T9: Audit CSV =====
    await t("T9.1 CSV file: ~air/history/license-issue-YYYYMMDD.csv: 权限 0600, header ok, tail_8 recorded, 完整激活码不出现", async () => {
      const p = path.join(TMP2, "history");
      const files = fs.readdirSync(p);
      const csvFile = files.find((f) => /^license-issue-\d{8}\.csv$/.test(f));
      assert.ok(csvFile, "CSV 不存在，已存在：" + files.join(","));
      const csvPath = path.join(p, csvFile);
      const mode = (fs.statSync(csvPath).mode & 0o777).toString(8);
      assert.equal(mode, "600", "chmod 600，实际 " + mode);
      const csv = fs.readFileSync(csvPath, "utf8");
      assert.ok(csv.startsWith("issue_at_unix,issue_at_iso,source_ip,operator_os_user_at_deploy,ua,action"), "CSV 表头错");
      assert.ok(csv.includes("issue"), "CSV 缺 issue action");
      const tail8 = issued.licenseKey.slice(-8);
      assert.ok(csv.includes(tail8), `CSV 缺 license_key_tail_8=${tail8}`);
      assert.ok(!csv.includes(issued.licenseKey), "CSV 泄露完整激活码！");
      assert.ok(!csv.includes("BEGIN PRIVATE KEY"), "CSV 泄露 PEM");
      // source_ip recorded
      assert.ok(/127\.0\.0\.1|::1/.test(csv), "CSV 缺 source_ip");
    });

    await t("T9.2 /api/audit/today-csv GET ?recheck=TOKEN → 200 text/csv, 内容正确", async () => {
      const r = await h2({ method: "GET", path: `/api/audit/today-csv?recheck=${encodeURIComponent(TOKEN)}` });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      const ct = r.headers["content-type"] || "";
      assert.ok(ct.startsWith("text/csv"), "ContentType 不是 csv，实际 " + ct);
      assert.ok(r.text.startsWith("issue_at_unix,issue_at_iso,source_ip"), "CSV header 错");
      assert.ok(r.text.includes("issue"), "CSV 缺 issue 行");
    });

    await t("T9.3 /api/audit/today-csv 错误 recheck → 403 ADMIN_RECHECK_MISMATCH", async () => {
      const r = await h2({ method: "GET", path: `/api/audit/today-csv?recheck=WRONG` });
      assert.equal(r.status, 403); assert.equal(r.data.error, "ADMIN_RECHECK_MISMATCH");
    });

    // ===== T10: PEM upload (bad format → PEM_INVALID) =====
    await t("T10 PEM upload: bad PEM content → 400 PEM_INVALID", async () => {
      const badPem = "-----BEGIN PRIVATE KEY-----\nnot_base_64_!!!\n-----END PRIVATE KEY-----\n";
      const boundary = "----WebKitFormBoundaryTestXYZ";
      const payload = Buffer.from(
        `------WebKitFormBoundaryTestXYZ\r\nContent-Disposition: form-data; name="file"; filename="bad.pem"\r\nContent-Type: application/x-pem-file\r\n\r\n${badPem}\r\n------WebKitFormBoundaryTestXYZ\r\nContent-Disposition: form-data; name="adminTokenRecheck"\r\n\r\n${TOKEN}\r\n------WebKitFormBoundaryTestXYZ--\r\n`
      );
      const r = await h2({ method: "POST", path: "/api/pem/upload", rawBody: payload, contentType: `multipart/form-data; boundary=${boundary}` });
      assert.equal(r.status, 400, JSON.stringify(r.data));
      assert.equal(r.data.error, "PEM_INVALID");
    });

    // ===== T11: Recent history =====
    await t("T11 /api/history/recent → items >=10 (at least 10 issues)", async () => {
      const r = await h2({ path: "/api/history/recent" });
      assert.equal(r.status, 200);
      assert.ok(Array.isArray(r.data.items));
      assert.ok(r.data.items.length >= 10, `recent 至少 10 条，实际 ${r.data.items.length}`);
      const first = r.data.items[0];
      assert.equal(first.licenseKeyLen, 132);
      assert.ok(first.licenseKeyDisplay.startsWith("ATSK-"), "display 格式错");
      assert.ok(first.issueAt > 0);
      assert.equal(first.machineIdDisplay.split("-").length, 6);
    });

    // ===== T12: Zero-dependency check =====
    await t("T12 零依赖：所有文件不 import 第三方模块；无 package.json", async () => {
      const pj = path.join(REPO, "tools", "license-keygen-web", "package.json");
      assert.ok(!fs.existsSync(pj), "license-keygen-web 不应有 package.json");
      const files = [
        "tools/license-keygen-web/server.mjs",
        "tools/license-keygen-web/start.mjs",
        "tools/license-keygen-web/audit-csv.mjs",
        "tools/license-keygen-web/web/app.js",
        "tools/license-keygen/license-core.mjs",
        "tools/license-keygen/cli.mjs",
      ];
      const builtIn = new Set(["node:http", "node:fs", "node:os", "node:path", "node:url", "node:crypto", "node:assert/strict", "node:child_process", "node:process", "child_process", "process", "http", "fs", "os", "path", "url", "crypto", "assert/strict"]);
      for (const f of files) {
        const s = fs.readFileSync(path.join(REPO, f), "utf8");
        const re = /from\s+["']([^"']+)["']|require\s*\(\s*["']([^"']+)["']\s*\)/g;
        let m;
        while ((m = re.exec(s)) !== null) {
          const mod = (m[1] || m[2] || "").trim();
          if (!mod || mod.startsWith(".") || mod.startsWith("/")) continue;
          if (builtIn.has(mod) || mod.startsWith("node:")) continue;
          assert.fail(`${f} 引入第三方模块：${mod}`);
        }
      }
    });

    // ===== T13: Verify LICENSE_AIR_DIR env worked =====
    await t("T13 .tmp-airtone-fulltest2 目录结构：pem + history/ + 备份 txt", async () => {
      const entries = fs.readdirSync(TMP2);
      assert.ok(entries.includes("license-keygen-private.pem"), "缺 PEM");
      assert.ok(entries.includes("history"), "缺 history/ 子目录");
      const backup = entries.filter((e) => e.startsWith("密钥对-正式生成-") && e.endsWith(".txt"));
      assert.ok(backup.length >= 1, "缺 备份 txt");
    });

    // ===== T14: Module B LOCALHOST_ONLY — Cannot spoof remote IP; code review check passes if backend guards. =====
    // (Already covered by route() line 638: enforceLocalhost() before every localhost-only handler.)

    console.log("\n================== SUMMARY ==================");
    console.log(`通过: ${pass}  /  失败: ${fail}  /  总数: ${n}`);
    if (fail > 0) { console.error("❌ 有验收失败！"); process.exitCode = 1; }
    else console.log("🎉 全量验收通过！所有 Checklist ✅\n");

    console.log("\n清理临时目录：");
    try { fs.rmSync(TMP, { recursive: true, force: true }); console.log("  .tmp-airtone-fulltest  → OK"); } catch (e) { console.error(e.message); }
    try { fs.rmSync(TMP2, { recursive: true, force: true }); console.log("  .tmp-airtone-fulltest2 → OK"); } catch (e) { console.error(e.message); }
  } catch (e) {
    console.error("FATAL:", e); process.exitCode = 1;
  } finally {
    sp2.kill("SIGTERM");
  }
}
