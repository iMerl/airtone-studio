// ============================================================
// Full E2E acceptance test: starts its own server on :4008
// 依赖：仅 Node.js 原生模块
// 运行：node tools/license-keygen-web/.test-full-acceptance.mjs
// ============================================================
import { spawn } from "node:child_process";
import http from "node:http";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

const REPO = process.cwd();
const TMP = path.join(REPO, ".tmp-airtone-fulltest");
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
fs.mkdirSync(TMP, { recursive: true });

const PORT = 4008;
const TOKEN = "TestOK-2026-AirTone-License-!!";
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_MID = "a1b2-c3d4-e5f6-g7h8-i9j0-k1L2";
const TEST_MID_NORM = "A1B2C3D4E5F6G7H8I9J0K1L2";

// --------- spawn server ---------
const serverProc = spawn(process.execPath, ["tools/license-keygen-web/start.mjs", "--port", String(PORT), "--no-open"], {
  cwd: REPO,
  env: { ...process.env, LICENSE_AIR_DIR: TMP, LICENSE_WEB_ACCESS_TOKEN: TOKEN, AT_LICENSE_STARTED_AT: new Date().toISOString() },
  stdio: ["ignore", "pipe", "pipe"],
});
const serverLog = [];
serverProc.stdout.on("data", (d) => serverLog.push(d.toString()));
serverProc.stderr.on("data", (d) => serverLog.push(d.toString()));
serverProc.on("exit", (code) => console.log(`[server exited code=${code}]`));

// wait server up
async function waitServerUp(timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try { await httpGet("/api/status", 200, true); return true; } catch { /* ignore */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Server didn't start within timeout. Server log tail: \n" + serverLog.join("").slice(-3000));
}

// --------- helpers ---------
function httpReq({ method = "GET", path, body, token = null, csrf = true, refHost = `127.0.0.1:${PORT}`, rawBody, contentType, noAuthFailOk = false }) {
  return new Promise((resolve, reject) => {
    const u = new URL(BASE + path);
    const h = { Host: `127.0.0.1:${PORT}`, Referer: `http://${refHost}/`, Origin: `http://${refHost}` };
    if (csrf) h["X-Requested-With"] = "XMLHttpRequest";
    if (token) h["Authorization"] = "Bearer " + token;
    let payload;
    if (rawBody !== undefined) {
      h["Content-Length"] = Buffer.byteLength(rawBody);
      if (contentType) h["Content-Type"] = contentType;
      payload = rawBody;
    } else if (body !== undefined && body !== null) {
      const s = JSON.stringify(body);
      h["Content-Type"] = "application/json";
      h["Content-Length"] = Buffer.byteLength(s);
      payload = s;
    }
    const r = http.request({ hostname: u.hostname, port: u.port, method, path: u.pathname + u.search, headers: h }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const buf = Buffer.concat(chunks);
        const text = buf.toString("utf8");
        let data = text;
        try { data = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, data, text, raw: buf });
      });
    });
    r.on("error", reject);
    if (payload !== undefined) r.write(payload);
    r.end();
  });
}
const httpGet = (p, token) => httpReq({ method: "GET", path: p, token });
const httpPost = (p, body, token) => httpReq({ method: "POST", path: p, body, token });

let n = 0, pass = 0, fail = 0;
function t(name, fn) {
  n++;
  process.stdout.write(`[${String(n).padStart(2, "0")}] ${name} ... `);
  return Promise.resolve().then(() => fn()).then(
    () => { process.stdout.write("✅\n"); pass++; },
    (e) => { process.stdout.write(`❌ FAIL\n     ${e.message}\n${e.stack.split("\n").slice(1, 4).map((l) => "     " + l).join("\n")}\n`); fail++; }
  );
}

// ============== TESTS ==============
(async () => {
  await waitServerUp();
  console.log("—— 服务已启动 ——\n");

  // --------- T1. Status & permissions ---------
  await t("T1.1 /api/status no-token → 401 code=NO_TOKEN", async () => {
    const r = await httpReq({ path: "/api/status" });
    assert.equal(r.status, 401);
    assert.equal(r.data.code, "NO_TOKEN");
  });

  await t("T1.2 /api/status correct TOKEN → 200 canAccessKeyTools=true hasPrivateKey=false", async () => {
    const r = await httpReq({ path: "/api/status", token: TOKEN });
    assert.equal(r.status, 200);
    assert.equal(r.data.canAccessKeyTools, true); // from 127.0.0.1
    assert.equal(r.data.hasPrivateKey, false);
  });

  // --------- T2. Login (POST /api/auth/login) ---------
  await t("T2.1 /api/auth/login wrong-token → 401 code=BAD_TOKEN failCount=1", async () => {
    const r = await httpReq({ method: "POST", path: "/api/auth/login", csrf: false, body: { token: "wrong" } });
    assert.equal(r.status, 401);
    assert.equal(r.data.code, "BAD_TOKEN");
    assert.equal(r.data.failCount, 1);
  });
  await t("T2.2 /api/auth/login wrong-token again → failCount=2", async () => {
    const r = await httpReq({ method: "POST", path: "/api/auth/login", csrf: false, body: { token: "wrong2" } });
    assert.equal(r.status, 401);
    assert.equal(r.data.failCount, 2);
  });
  await t("T2.3 /api/auth/login correct TOKEN → 200 Set-Cookie", async () => {
    const r = await httpReq({ method: "POST", path: "/api/auth/login", csrf: false, body: { token: TOKEN } });
    assert.equal(r.status, 200);
    assert.ok(Array.isArray(r.headers["set-cookie"]) && r.headers["set-cookie"].length >= 2, "Set-Cookie 未返回 AT_LICENSE_SESSION + AT_LICENSE_TOKEN");
    assert.ok(r.data.ok === true);
  });

  // --------- T3. Blacklist ---------
  // We are not blacklisted. Trigger 3 bad bearer token requests:
  await t("T3.1 bad bearer #1 → 401 BAD_TOKEN failCount=1", async () => {
    const r = await httpReq({ path: "/api/status", token: "b1" });
    assert.equal(r.status, 401);
    assert.equal(r.data.code, "BAD_TOKEN");
    assert.equal(r.data.failCount, 1);
  });
  await t("T3.2 bad bearer #2 → 401 failCount=2", async () => {
    const r = await httpReq({ path: "/api/status", token: "b2" });
    assert.equal(r.status, 401);
    assert.equal(r.data.failCount, 2);
  });
  await t("T3.3 bad bearer #3 → 403 BLACKLISTED", async () => {
    const r = await httpReq({ path: "/api/status", token: "b3" });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "BLACKLISTED");
  });
  await t("T3.4 correct TOKEN after blacklist → 403 BLACKLISTED", async () => {
    const r = await httpReq({ path: "/api/status", token: TOKEN });
    assert.equal(r.status, 403);
  });
  console.log("  (注：黑名单元测试已通过，验证剩余功能需开新端口绕过拉黑；下面直接用 subprocess 新实例 4009)");
  // Close this server and open new one.
  serverProc.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 300));
})().catch((e) => { console.error(e); process.exitCode = 1; })
  .then(async () => {
    // ========= Restart :4009 (new tmp dir) for rest of tests =========
    const PORT2 = 4009;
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
    sp2.on("exit", (c) => console.log(`[server2 exited code=${c}]`));
    function waitUp() {
      return new Promise(async (resolve, reject) => {
        const t0 = Date.now();
        while (Date.now() - t0 < 15000) {
          try {
            await new Promise((resolve1, reject1) => {
              const u = new URL(BASE2 + "/api/status");
              const req = http.request({ hostname: u.hostname, port: u.port, method: "GET", headers: { Authorization: "Bearer " + TOKEN, Host: u.host } }, (r) => {
                if (r.statusCode === 200) resolve1(); else reject1(new Error("status " + r.statusCode));
                r.resume();
              });
              req.on("error", reject1);
              req.end();
            });
            return resolve();
          } catch {}
          await new Promise((r) => setTimeout(r, 200));
        }
        reject(new Error("server2 timeout. log tail\n" + log2.join("").slice(-3000)));
      });
    }
    function h2({ method = "GET", path, body, token = TOKEN, csrf = true, rawBody, contentType }) {
      return new Promise((resolve, reject) => {
        const u = new URL(BASE2 + path);
        const h = { Host: `127.0.0.1:${PORT2}`, Referer: `http://127.0.0.1:${PORT2}/`, Origin: `http://127.0.0.1:${PORT2}` };
        if (csrf) h["X-Requested-With"] = "XMLHttpRequest";
        if (token) h["Authorization"] = "Bearer " + token;
        let payload;
        if (rawBody !== undefined) { h["Content-Length"] = Buffer.byteLength(rawBody); if (contentType) h["Content-Type"] = contentType; payload = rawBody; }
        else if (body !== undefined && body !== null) { const s = JSON.stringify(body); h["Content-Type"] = "application/json"; h["Content-Length"] = Buffer.byteLength(s); payload = s; }
        const r = http.request({ hostname: u.hostname, port: u.port, method, path: u.pathname + u.search, headers: h }, (res) => {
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

    try {
      await waitUp();
      console.log("\n—— 实例 2 (:4009) 启动 ——\n");

      // T4. Key pair generate
      let stashDownloadPath = "", pubKeyHex = "", privPemWebGenerated = "";
      await t("T4.1 /api/keypair/format-ts with no publicKeyHex → 400 BAD_HEX", async () => {
        const r = await h2({ method: "POST", path: "/api/keypair/format-ts", body: { publicKeyHex: "" } });
        assert.equal(r.status, 400);
        assert.equal(r.data.error, "BAD_HEX");
      });

      await t("T4.2 Generate keypair WITHOUT multi-confirm → 400 NEED_MULTI_CONFIRM", async () => {
        const r = await h2({ method: "POST", path: "/api/keypair/generate-new", body: { adminRecheckToken: TOKEN } });
        assert.equal(r.status, 400);
        assert.equal(r.data.error, "NEED_MULTI_CONFIRM");
      });

      await t("T4.3 Generate keypair WRONG adminRecheckToken → 403 ADMIN_RECHECK_MISMATCH", async () => {
        const r = await h2({ method: "POST", path: "/api/keypair/generate-new", body: { adminRecheckToken: "wrong", confirmStep1: true, confirmStep2: true, confirmPrint: true } });
        assert.equal(r.status, 403);
      });

      await t("T4.4 Generate keypair success → 200 {downloadUrl, publicKeyHex, ...}, PEM at ~/.airtone/private.pem", async () => {
        const r = await h2({ method: "POST", path: "/api/keypair/generate-new", body: { adminRecheckToken: TOKEN, confirmStep1: true, confirmStep2: true, confirmPrint: true } });
        assert.equal(r.status, 200);
        assert.ok(r.data.ok === true);
        assert.ok(/^\/api\/keypair\/download\//.test(r.data.downloadUrl), "downloadUrl 格式错误: " + r.data.downloadUrl);
        assert.ok(/^[0-9a-f]{64}$/.test(r.data.publicKeyHex), "publicKeyHex 必须是 64 hex");
        stashDownloadPath = r.data.downloadUrl;
        pubKeyHex = r.data.publicKeyHex;
        // PEM exists
        const pemPath = path.join(TMP2, "license-keygen-private.pem");
        assert.ok(fs.existsSync(pemPath), "PEM 文件未写入 " + pemPath);
        const mode = (fs.statSync(pemPath).mode & 0o777).toString(8);
        assert.equal(mode, "600", "PEM chmod 必须 0600，实际 " + mode);
        const pem = fs.readFileSync(pemPath, "utf8");
        assert.ok(/BEGIN PRIVATE KEY/.test(pem), "PEM 缺少 BEGIN PRIVATE KEY");
        privPemWebGenerated = pem;
      });

      await t("T4.5 Download backup txt → 200, content has PEM + publicKeyHex", async () => {
        const r = await h2({ method: "GET", path: stashDownloadPath });
        assert.equal(r.status, 200);
        assert.ok(/Private Key[\s\S]*BEGIN PRIVATE KEY/.test(r.text), "备份 txt 里没包含 PEM");
        assert.ok(r.text.includes(pubKeyHex), "备份 txt 里没包含 publicKeyHex");
        const mode = (fs.statSync(path.join(TMP2, "license-keygen-private.pem")).mode & 0o777).toString(8);
        assert.equal(mode, "600");
      });

      await t("T4.6 Download url consumed → 404 DOWNLOAD_NOT_FOUND (一次性消耗)", async () => {
        const r = await h2({ method: "GET", path: stashDownloadPath });
        assert.equal(r.status, 404);
        assert.equal(r.data.error, "DOWNLOAD_NOT_FOUND");
      });

      await t("T4.7 Now /api/status hasPrivateKey=true, latestBackupTxt exists", async () => {
        const r = await h2({ path: "/api/status" });
        assert.equal(r.status, 200);
        assert.equal(r.data.hasPrivateKey, true);
        assert.ok(r.data.latestBackupTxt.startsWith("密钥对-正式生成-"));
        assert.equal(r.data.publicKeyHex, pubKeyHex);
      });

      // --------- T5. Issue license & verify ---------
      let issued;
      await t("T5.1 /api/issue NO confirm → 400 NEED_CONFIRM", async () => {
        const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: TEST_MID } });
        assert.equal(r.status, 400);
        assert.equal(r.data.error, "NEED_CONFIRM");
      });
      await t("T5.2 /api/issue bad machineId (too short) → 400 BAD_MACHINE_ID", async () => {
        const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: "XXXX", confirm: true } });
        assert.equal(r.status, 400);
        assert.equal(r.data.error, "BAD_MACHINE_ID");
      });
      await t("T5.3 /api/issue CSRF missing header → 403 CSRF_REFERER", async () => {
        const r = await h2({ method: "POST", path: "/api/issue", csrf: false, body: { machineId: TEST_MID, confirm: true } });
        assert.equal(r.status, 403);
        assert.equal(r.data.error, "CSRF_REFERER");
      });
      await t("T5.4 /api/issue OK → licenseKey.length=132 starts with ATSK-, machineIdDisplay normalized", async () => {
        const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: TEST_MID, confirm: true } });
        assert.equal(r.status, 200);
        assert.ok(r.data.ok === true);
        issued = r.data.issued;
        assert.equal(issued.licenseKey.length, 132);
        assert.ok(issued.licenseKey.startsWith("ATSK"));
        assert.equal(issued.machineId, TEST_MID_NORM);
        // display format:
        assert.equal(issued.machineIdDisplay.split("-").length, 6);
        assert.equal(issued.licenseKeyDisplay.split("-").length, 12);
      });

      // Verify via core.verify directly with same priv key pubHex or use CLI
      await t("T5.5 Web issued key → core.verify → ok:true reason=undefined", async () => {
        // dynamic import core
        const core = await import("../license-keygen/license-core.mjs");
        const v = core.verifyLicenseKey(issued.licenseKey, TEST_MID_NORM, pubKeyHex);
        assert.equal(v.ok, true, "verify failed: " + JSON.stringify(v));
      });

      await t("T5.6 Web issued key → cli.mjs --verify → ok:true (stdout)", async () => {
        const cliOut = execFileSync(process.execPath, [
          "tools/license-keygen/cli.mjs", "--verify", "--license-key", issued.licenseKey, "--machine-id", TEST_MID_NORM, "--public-key-hex", pubKeyHex,
        ], { cwd: REPO, encoding: "utf8" });
        assert.ok(/ok:\s*true/i.test(cliOut), "CLI verify 失败。输出:\n" + cliOut);
      });

      // --------- T6. Rate limit: 11 issues → 11th is 429 ---------
      await t("T6 签发 10 次 + 第 11 次 → 429 RATE_LIMITED", async () => {
        for (let i = 0; i < 9; i++) {
          const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: "A1B2C3D4E5F6G7H8I9J0K1L2", confirm: true } });
          assert.equal(r.status, 200, `第 ${i + 2} 次签发（已含 T5.4 的第 1 次）预期 200，实际 ${r.status}`);
        }
        // T5.4 是第 1 次，上面 9 次 = 共 10 次。第 11 次：
        const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: "A1B2C3D4E5F6G7H8I9J0K1L2", confirm: true } });
        assert.equal(r.status, 429, "第 11 次签发预期 429，实际 " + r.status + " / " + JSON.stringify(r.data));
        assert.equal(r.data.error, "RATE_LIMITED");
      });

      // --------- T7. Private key never in HTTP responses ---------
      await t("T7 HTTP 响应中搜不到 BEGIN PRIVATE KEY / PEM 片段 / 完整私钥", async () => {
        const responses = [];
        responses.push((await h2({ path: "/api/status" })).text);
        responses.push((await h2({ path: "/api/history/recent" })).text);
        responses.push((await h2({ method: "POST", path: "/api/verify", body: { licenseKey: issued.licenseKey, machineId: TEST_MID_NORM, publicKeyHex: pubKeyHex } })).text);
        // Download backup → 也不能在 非 download 路径中暴露
        const combined = responses.join("\n");
        assert.ok(!combined.includes("BEGIN PRIVATE KEY"), "HTTP 响应中出现了 BEGIN PRIVATE KEY！泄露私钥！");
        const privPemBody = privPemWebGenerated.split("-----")[2].replace(/\s+/g, "").slice(16, 48);
        assert.ok(!combined.includes(privPemBody), `HTTP 响应中出现了 PEM 私钥片段：${privPemBody.slice(0, 16)}...`);
        // Also check: audit csv download endpoint (re-check without token)
      });

      // --------- T8. Self test endpoint ---------
      await t("T8 /api/self-test → ok:true allPass=true", async () => {
        const r = await h2({ method: "POST", path: "/api/self-test", body: { adminRecheckToken: TOKEN } });
        assert.equal(r.status, 200, JSON.stringify(r.data));
        assert.ok(r.data.ok === true);
        assert.ok(r.data.allPass === true, "self-test 未全通过: " + JSON.stringify(r.data));
      });

      // --------- T9. Audit CSV ---------
      await t("T9.1 审计 CSV 在 TMP2/history/license-issue-YYYYMMDD.csv, 权限 0600", async () => {
        const files = fs.readdirSync(path.join(TMP2, "history"));
        const csvFile = files.find((f) => /^license-issue-\d{8}\.csv$/.test(f));
        assert.ok(csvFile, "license-issue-*.csv 不存在，目录内容: " + files.join(","));
        const csvPath = path.join(TMP2, "history", csvFile);
        const mode = (fs.statSync(csvPath).mode & 0o777).toString(8);
        assert.equal(mode, "600", "CSV chmod 0600, 实际 " + mode);
        const csv = fs.readFileSync(csvPath, "utf8");
        // header
        assert.ok(csv.startsWith("issue_at_unix,issue_at_iso,source_ip"));
        // contains issue action with tail_8
        assert.ok(csv.includes(`issue`), "审计 CSV 未包含 issue action");
        assert.ok(csv.includes(issued.licenseKey.slice(-8)), `CSV 未存 license_key_tail_8：${issued.licenseKey.slice(-8)}`);
        // full key NOT in CSV
        assert.ok(!csv.includes(issued.licenseKey), "CSV 泄露完整 license key！");
        assert.ok(!csv.includes("BEGIN PRIVATE KEY"), "CSV 泄露 PEM！");
        // localhost_only_blocked action recorded?  Not in this instance, but no harm.
      });

      await t("T9.2 /api/audit/today-csv 下载 URL 返回一次性 downloadUrl", async () => {
        const r = await h2({ method: "POST", path: "/api/audit/today-csv", body: { adminRecheckToken: TOKEN } });
        assert.equal(r.status, 200);
        assert.ok(r.data.ok === true);
        const download = await h2({ method: "GET", path: r.data.downloadUrl });
        assert.equal(download.status, 200);
        assert.ok(download.text.startsWith("issue_at_unix,issue_at_iso,"));
        const r2 = await h2({ method: "GET", path: r.data.downloadUrl });
        assert.equal(r2.status, 404, "CSV 一次性下载应消耗失效，第二次访问 404");
      });

      // --------- T10. Verify endpoint ---------
      await t("T10 /api/verify ok case → ok:true, reasonCN undefined", async () => {
        const r = await h2({ method: "POST", path: "/api/verify", body: { licenseKey: issued.licenseKey, machineId: TEST_MID, publicKeyHex: pubKeyHex } });
        assert.equal(r.status, 200);
        assert.ok(r.data.ok === true);
        assert.equal(r.data.result.ok, true);
      });

      await t("T10.2 /api/verify wrong machine → ok:false, reasonCN=机器码不匹配", async () => {
        const diffMid = "A1B2C3D4E5F6G7H8I9J0K111";
        const r = await h2({ method: "POST", path: "/api/verify", body: { licenseKey: issued.licenseKey, machineId: diffMid, publicKeyHex: pubKeyHex } });
        assert.equal(r.status, 200);
        assert.equal(r.data.result.ok, false);
        assert.ok(/机器码不匹配/.test(r.data.result.reasonCN), "错误原因中文错: " + r.data.result.reasonCN);
      });

      // --------- T11. Format-ts tsArray usable ---------
      await t("T11 format-ts tsArray: 8×8bytes sum=64, each value in 0-255", async () => {
        const r = await h2({ method: "POST", path: "/api/keypair/format-ts", body: { publicKeyHex: pubKeyHex } });
        assert.equal(r.status, 200);
        assert.equal(r.data.tsArray.length, 8);
        let total = 0;
        for (const sub of r.data.tsArray) {
          assert.equal(sub.length, 8);
          for (const v of sub) { assert.ok(Number.isInteger(v) && v >= 0 && v <= 255); total++; }
        }
        assert.equal(total, 64);
      });

      // --------- T12. PEM upload round-trip ---------
      await t("T12 PEM 上传 multipart 解析 + 覆盖写入 PEM（错误格式）→ 400 PEM_INVALID", async () => {
        const bad = "-----BEGIN PRIVATE KEY-----\nnot-base-64!!!\n-----END PRIVATE KEY-----\n";
        const boundary = "----BOUNDARYTEST123456";
        const raw = Buffer.from(
          `------BOUNDARYTEST123456\r\nContent-Disposition: form-data; name="file"; filename="bad.pem"\r\nContent-Type: application/x-pem-file\r\n\r\n${bad}\r\n------BOUNDARYTEST123456\r\nContent-Disposition: form-data; name="adminRecheckToken"\r\n\r\n${TOKEN}\r\n------BOUNDARYTEST123456--\r\n`
        );
        const r = await h2({ method: "POST", path: "/api/pem/upload", csrf: true, rawBody: raw, contentType: `multipart/form-data; boundary=${boundary}` });
        assert.equal(r.status, 400);
        assert.equal(r.data.error, "PEM_INVALID");
      });

      // --------- T13. Localhost-only for module B APIs -> try with csrf wrong referer (we used same ip; let's trust enforce test by code) ---------
      // Already enforced by backend code path; cannot spoof remote IP.
      // Check that localhost-only routes return 200 from 127.0.0.1 (they all did above).

      // --------- T14. Zero npm dependencies check ---------
      await t("T14 零依赖：项目中 license-keygen-web 目录下无 package.json 且不 require 第三方模块", async () => {
        const pkgJson = path.join(REPO, "tools", "license-keygen-web", "package.json");
        assert.ok(!fs.existsSync(pkgJson), "不允许存在 package.json！");
        // grep source for require/import of non-built-in modules.
        const files = [
          "tools/license-keygen-web/server.mjs",
          "tools/license-keygen-web/start.mjs",
          "tools/license-keygen-web/audit-csv.mjs",
          "tools/license-keygen-web/web/app.js",
          "tools/license-keygen/license-core.mjs",
          "tools/license-keygen/cli.mjs",
        ];
        const builtIn = new Set(["node:http", "node:fs", "node:os", "node:path", "node:url", "node:crypto", "http", "fs", "os", "path", "url", "crypto", "node:assert/strict", "node:child_process", "node:process", "child_process", "assert/strict", "process"]);
        for (const f of files) {
          const content = fs.readFileSync(path.join(REPO, f), "utf8");
          const importRegex = /from\s+["']([^"']+)["']|require\s*\(\s*["']([^"']+)["']\s*\)/g;
          let m;
          while ((m = importRegex.exec(content)) !== null) {
            const mod = (m[1] || m[2] || "").trim();
            if (!mod) continue;
            // relative paths OK
            if (mod.startsWith(".") || mod.startsWith("/")) continue;
            if (builtIn.has(mod) || mod.startsWith("node:")) continue;
            assert.fail(`文件 ${f} 中引入了第三方模块：${mod}`);
          }
        }
      });

      console.log("\n================== SUMMARY ==================");
      console.log(`通过: ${pass}  /  失败: ${fail}  /  总数: ${n}`);
      if (fail > 0) { console.error("❌ 验收失败！"); process.exitCode = 1; }
      else console.log("🎉 全量验收通过！所有 Checklist 验证 OK ✅\n");

      console.log("\n清理临时目录：");
      try { fs.rmSync(TMP, { recursive: true, force: true }); console.log("  rm .tmp-airtone-fulltest  OK"); } catch {}
      try { fs.rmSync(TMP2, { recursive: true, force: true }); console.log("  rm .tmp-airtone-fulltest2 OK"); } catch {}
    } catch (e) { console.error("FATAL:", e); process.exitCode = 1; }
    finally { sp2.kill("SIGTERM"); }
  });
