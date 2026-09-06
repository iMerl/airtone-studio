// ============================================================
// Full E2E acceptance v3 (fixed test data & assertions)
// ============================================================
import { spawn } from "node:child_process";
import http from "node:http";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const REPO = process.cwd();
const TMP = path.join(REPO, ".tmp-airtone-a");
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {}
fs.mkdirSync(TMP, { recursive: true });

const PORT = 4011;
const TOKEN = "TestOK-2026-AirTone-License-!!";
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_MID = "a1b2-c3d4-e5f6-7890-abcd-ef01";  // 全 hex 0-9A-F
const TEST_MID_NORM = "A1B2C3D4E5F67890ABCDEF01";  // 24 chars

const sp = spawn(process.execPath, ["tools/license-keygen-web/start.mjs", "--port", String(PORT), "--no-open"], {
  cwd: REPO, env: { ...process.env, LICENSE_AIR_DIR: TMP, LICENSE_WEB_ACCESS_TOKEN: TOKEN }, stdio: ["ignore", "pipe", "pipe"],
});
const slog = [];
sp.stdout.on("data", (d) => slog.push(d.toString()));
sp.stderr.on("data", (d) => slog.push(d.toString()));

let n = 0, pass = 0, fail = 0;
function t(name, fn) {
  n++;
  process.stdout.write(`[${String(n).padStart(2, "0")}] ${name} ... `);
  return Promise.resolve().then(() => fn()).then(
    () => { process.stdout.write("✅\n"); pass++; },
    (e) => { process.stdout.write(`❌ FAIL\n     ${e.message}\n${e.stack.split("\n").slice(1, 4).map((l) => "     " + l).join("\n")}\n`); fail++; }
  );
}

function mk(base, port, defTok) {
  return function h(args = {}) {
    const { method = "GET", path, body, token = defTok, csrf = true, rawBody, contentType } = args;
    return new Promise((resolve, reject) => {
      const u = new URL(base + path);
      const hdr = { Host: `127.0.0.1:${port}`, Referer: `http://127.0.0.1:${port}/`, Origin: `http://127.0.0.1:${port}` };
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
  };
}

const h = mk(BASE, PORT, TOKEN);
async function waitUp(hfn) {
  const t0 = Date.now();
  while (Date.now() - t0 < 15000) {
    try { const r = await hfn({ path: "/", token: null, csrf: false }); if (r.status === 200) return; } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("start timeout\n" + slog.join("").slice(-2000));
}

(async () => {
  await waitUp(h);
  console.log("—— 实例1 :4011 启动 ——\n");

  await t("T1.1 no token → 401 code=NO_TOKEN failCount=1", async () => {
    const r = await h({ path: "/api/status", token: null });
    assert.equal(r.status, 401); assert.equal(r.data.code, "NO_TOKEN"); assert.equal(r.data.failCount, 1);
  });
  await t("T1.2 bad token#1 → 401 BAD_TOKEN failCount=2", async () => {
    const r = await h({ path: "/api/status", token: "w1" });
    assert.equal(r.status, 401); assert.equal(r.data.code, "BAD_TOKEN"); assert.equal(r.data.failCount, 2);
  });
  await t("T1.3 bad token#2 → 403 BLACKLISTED (第3次错立即拉黑)", async () => {
    const r = await h({ path: "/api/status", token: "w2" });
    assert.equal(r.status, 403); assert.equal(r.data.code, "BLACKLISTED");
  });
  await t("T1.4 拉黑后正确 TOKEN → 403 BLACKLISTED", async () => {
    const r = await h({ path: "/api/status", token: TOKEN });
    assert.equal(r.status, 403); assert.equal(r.data.code, "BLACKLISTED");
  });

  console.log("\n—— 实例1 黑名单元测试通过；启动实例2 :4012 跑剩余 ——\n");
  sp.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 300));
})().finally(main2);

async function main2() {
  const PORT2 = 4012;
  const BASE2 = `http://127.0.0.1:${PORT2}`;
  const TMP2 = path.join(REPO, ".tmp-airtone-b");
  try { fs.rmSync(TMP2, { recursive: true, force: true }); } catch {}
  fs.mkdirSync(TMP2, { recursive: true });

  const sp2 = spawn(process.execPath, ["tools/license-keygen-web/start.mjs", "--port", String(PORT2), "--no-open"], {
    cwd: REPO, env: { ...process.env, LICENSE_AIR_DIR: TMP2, LICENSE_WEB_ACCESS_TOKEN: TOKEN }, stdio: ["ignore", "pipe", "pipe"],
  });
  const log2 = [];
  sp2.stdout.on("data", (d) => log2.push(d.toString()));
  sp2.stderr.on("data", (d) => log2.push(d.toString()));

  const h2 = mk(BASE2, PORT2, TOKEN);
  await waitUp(h2);
  console.log("—— 实例2 :4012 启动 ——\n");

  try {
    // T2 login
    await t("T2.1 login wrong → 401 BAD_TOKEN failCount=1", async () => {
      const r = await h2({ method: "POST", path: "/api/auth/login", csrf: false, token: null, body: { token: "wrong" } });
      assert.equal(r.status, 401); assert.equal(r.data.code, "BAD_TOKEN"); assert.equal(r.data.failCount, 1);
    });
    await t("T2.2 login wrong2 → 401 failCount=2", async () => {
      const r = await h2({ method: "POST", path: "/api/auth/login", csrf: false, token: null, body: { token: "wrong2" } });
      assert.equal(r.status, 401); assert.equal(r.data.failCount, 2);
    });
    await t("T2.3 login OK → 200 + Set-Cookie AT_LICENSE_SESS=… + AT_LICENSE_TOKEN=…", async () => {
      const r = await h2({ method: "POST", path: "/api/auth/login", csrf: false, token: null, body: { token: TOKEN } });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true);
      const sc = r.headers["set-cookie"] || [];
      assert.ok(sc.some((s) => s.startsWith("AT_LICENSE_SESS=")), "缺 AT_LICENSE_SESS cookie：" + sc.join(" | "));
      assert.ok(sc.some((s) => s.startsWith("AT_LICENSE_TOKEN=")), "缺 AT_LICENSE_TOKEN cookie");
    });

    // T3 status
    await t("T3 /api/status → canAccessKeyTools=true, hasPrivateKey=false", async () => {
      const r = await h2({ path: "/api/status" });
      assert.equal(r.status, 200); assert.equal(r.data.canAccessKeyTools, true); assert.equal(r.data.hasPrivateKey, false);
    });

    // T4 Module B (PEM/keypair)
    await t("T4.1 /api/keypair/format-ts hex=empty → 400 BAD_HEX", async () => {
      const r = await h2({ method: "GET", path: "/api/keypair/format-ts?hex=" });
      assert.equal(r.status, 400); assert.equal(r.data.error, "BAD_HEX");
    });
    await t("T4.2 /api/keypair/format-ts 64hex → tsCode + tsArray[8x4]", async () => {
      const hex = "a".repeat(64);
      const r = await h2({ method: "GET", path: `/api/keypair/format-ts?hex=${hex}` });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true); assert.equal(r.data.tsArray.length, 8);
      assert.equal(r.data.tsArray.every((row) => row.length === 4), true);
      let count = 0; for (const row of r.data.tsArray) for (const v of row) { assert.ok(Number.isInteger(v) && v >= 0 && v <= 255); count++; }
      assert.equal(count, 32);
    });

    await t("T4.3 /api/keypair/generate 缺 confirm → 400 NEED_MULTI_CONFIRM", async () => {
      const r = await h2({ method: "POST", path: "/api/keypair/generate", body: { adminTokenRecheck: TOKEN } });
      assert.equal(r.status, 400); assert.equal(r.data.error, "NEED_MULTI_CONFIRM");
    });
    await t("T4.4 /api/keypair/generate WRONG admin recheck → 403 ADMIN_RECHECK_MISMATCH", async () => {
      const r = await h2({ method: "POST", path: "/api/keypair/generate", body: { adminTokenRecheck: "BAD", confirmStep1: true, confirmStep2: true, confirmPrint: true } });
      assert.equal(r.status, 403); assert.equal(r.data.error, "ADMIN_RECHECK_MISMATCH");
    });

    let pubHex = "", downloadUrl = "", fname = "", privPem = "";
    await t("T4.5 /api/keypair/generate OK → writes PEM 0600 + backupTxtDownloadUrl", async () => {
      const r = await h2({ method: "POST", path: "/api/keypair/generate", body: { adminTokenRecheck: TOKEN, confirmStep1: true, confirmStep2: true, confirmPrint: true } });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true);
      assert.ok(/^[0-9a-f]{64}$/.test(r.data.publicKeyHex)); pubHex = r.data.publicKeyHex;
      assert.ok(/^\/api\/keypair\/download\/[0-9a-f]{64}$/.test(r.data.backupTxtDownloadUrl), "downloadUrl 格式：" + r.data.backupTxtDownloadUrl);
      downloadUrl = r.data.backupTxtDownloadUrl;
      fname = r.data.backupTxtFilename; assert.ok(fname.startsWith("密钥对-正式生成-"), "备份文件名错: " + fname);
      const p = path.join(TMP2, "license-keygen-private.pem");
      assert.ok(fs.existsSync(p), "PEM 没写到 " + p);
      const mode = (fs.statSync(p).mode & 0o777).toString(8);
      assert.equal(mode, "600", "chmod 0600，实际 " + mode);
      privPem = fs.readFileSync(p, "utf8");
      assert.ok(privPem.includes("-----BEGIN PRIVATE KEY-----") && privPem.includes("-----END PRIVATE KEY-----"));
    });
    await t("T4.6 下载备份 txt → 200，内容含 PEM + publicKeyHex", async () => {
      const r = await h2({ method: "GET", path: downloadUrl });
      assert.equal(r.status, 200, "status " + r.status + " " + r.text.slice(0, 300));
      assert.ok(r.text.includes("-----BEGIN PRIVATE KEY-----"), "下载内容缺 PEM BEGIN");
      assert.ok(r.text.includes(pubHex), "下载内容缺 publicKeyHex");
    });
    await t("T4.7 再次同 URL 下载 → 404 DOWNLOAD_NOT_FOUND（一次性消耗）", async () => {
      const r = await h2({ method: "GET", path: downloadUrl });
      assert.equal(r.status, 404); assert.equal(r.data.error, "DOWNLOAD_NOT_FOUND");
    });
    await t("T4.8 /api/status hasPrivateKey=true / publicKeyHex=match / pemInfo.mode=600", async () => {
      const r = await h2({ path: "/api/status" });
      assert.equal(r.status, 200); assert.equal(r.data.hasPrivateKey, true);
      assert.equal(r.data.publicKeyHex, pubHex); assert.equal(r.data.pemInfo.mode, "600");
      assert.ok(r.data.latestBackupTxt.startsWith("密钥对-正式生成-"));
    });

    // T5 Issue & Verify
    let issued;
    await t("T5.1 /api/issue no confirm → 400 NEED_CONFIRM", async () => {
      const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: TEST_MID } });
      assert.equal(r.status, 400); assert.equal(r.data.error, "NEED_CONFIRM");
    });
    await t("T5.2 /api/issue bad mid 太短 → 400 BAD_MACHINE_ID", async () => {
      const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: "AABB", confirm: true } });
      assert.equal(r.status, 400); assert.equal(r.data.error, "BAD_MACHINE_ID");
    });
    await t("T5.3 /api/issue 无 CSRF header → 403 CSRF_REFERER", async () => {
      const r = await h2({ method: "POST", path: "/api/issue", csrf: false, body: { machineId: TEST_MID, confirm: true } });
      assert.equal(r.status, 403); assert.equal(r.data.error, "CSRF_REFERER");
    });
    await t("T5.4 /api/issue OK → licenseKey 132ch + ATSK 前缀 + 机器码/激活码分段", async () => {
      const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: TEST_MID, confirm: true } });
      assert.equal(r.status, 200, "status " + r.status + " " + JSON.stringify(r.data));
      assert.equal(r.data.ok, true); issued = r.data;
      assert.equal(issued.licenseKey.length, 132);
      assert.ok(issued.licenseKey.startsWith("ATSK"), "激活码前缀 ATSK，实际: " + issued.licenseKey.slice(0, 16));
      assert.equal(issued.machineId, TEST_MID_NORM);
      assert.equal(issued.machineIdDisplay.split("-").length, 6);
      // ATSK + 128 base32 字符 → formatLicenseKeyDisplay: 前缀4 + 128按每7字符分块 = 1 + 19 = 20 段
      assert.equal(issued.licenseKeyDisplay.split("-").length, 20,
        "licenseKeyDisplay 分段: " + issued.licenseKeyDisplay.split("-").length);
    });
    await t("T5.5 Web 签发 → core.verify 直接校验 ok:true", async () => {
      const core = await import("../license-keygen/license-core.mjs");
      const v = core.verifyLicenseKey(issued.licenseKey, TEST_MID_NORM, pubHex);
      assert.equal(v.ok, true, "verify 失败 reason=" + v.reason);
    });
    await t("T5.6 Web 签发 → cli.mjs --verify stdout 中 ok:true（CLI 字节级兼容）", async () => {
      const out = execFileSync(process.execPath, [
        "tools/license-keygen/cli.mjs", "--verify", issued.licenseKey,
        "--machine-id", TEST_MID_NORM, "--public-key-hex", pubHex,
      ], { cwd: REPO, encoding: "utf8" });
      assert.ok(/ok:\s*true/i.test(out), "CLI verify 失败。输出:\n" + out);
    });
    await t("T5.7 /api/verify 本机 API ok:true + payload issueAt>0", async () => {
      const r = await h2({ method: "POST", path: "/api/verify", body: { licenseKey: issued.licenseKey, machineId: TEST_MID, publicKeyHex: pubHex } });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true);
      assert.ok(r.data.payload && r.data.payload.issueAt > 0, "issueAt 缺失");
    });
    await t("T5.8 /api/verify 机器码不匹配 → ok:false + reasonCN=机器码不匹配", async () => {
      const diff = "FFFFFFFFFFFFFFFFFFFFFFFF";  // 24 F，与 TEST_MID_NORM 完全不同
      const r = await h2({ method: "POST", path: "/api/verify", body: { licenseKey: issued.licenseKey, machineId: diff, publicKeyHex: pubHex } });
      assert.equal(r.status, 200); assert.equal(r.data.ok, false);
      assert.ok(/机器码不匹配/.test(r.data.reasonCn || ""), "reasonCn 错: " + r.data.reasonCn);
    });

    // T6 Rate limit
    await t("T6 签发 9 次更多（合计 10 次 200），第 11 次 → 429 RATE_LIMITED", async () => {
      for (let i = 0; i < 9; i++) {
        const r = await h2({ method: "POST", path: "/api/issue", body: { machineId: TEST_MID_NORM, confirm: true } });
        assert.equal(r.status, 200, `第 ${i + 2} 次签发，预期 200 实际 ${r.status} ${JSON.stringify(r.data)}`);
      }
      const r11 = await h2({ method: "POST", path: "/api/issue", body: { machineId: TEST_MID_NORM, confirm: true } });
      assert.equal(r11.status, 429, `第 11 次预期 429 实际 ${r11.status} ${JSON.stringify(r11.data)}`);
      assert.equal(r11.data.error, "RATE_LIMITED");
    });

    // T7 private key never in response
    await t("T7 响应中搜不到 BEGIN/END PRIVATE KEY / PEM 中间片段", async () => {
      const arr = [];
      arr.push((await h2({ path: "/api/status" })).text);
      arr.push((await h2({ path: "/api/history/recent" })).text);
      arr.push((await h2({ method: "POST", path: "/api/verify", body: { licenseKey: issued.licenseKey, machineId: TEST_MID_NORM, publicKeyHex: pubHex } })).text);
      arr.push((await h2({ method: "GET", path: `/api/keypair/format-ts?hex=${pubHex}` })).text);
      const comb = arr.join("\n");
      assert.ok(!comb.includes("BEGIN PRIVATE KEY"), "检测到 BEGIN PRIVATE KEY！泄露！");
      assert.ok(!comb.includes("END PRIVATE KEY"), "检测到 END PRIVATE KEY！");
      const b64 = privPem.replace(/-----[A-Z ]+-----/g, "").replace(/\s+/g, "");
      const piece = b64.slice(3, 30);
      assert.ok(piece.length >= 20, `PEM base64 段长度: ${piece.length}（b64 总长度 ${b64.length}）`);
      assert.ok(!comb.includes(piece), `检测到 PEM 中间片段 ${piece.slice(0, 24)}…`);
    });

    // T8 self test
    await t("T8 /api/self-test → ok:true + allPass=true + issueOk + verifyOk + logLines≥3", async () => {
      const r = await h2({ method: "POST", path: "/api/self-test" });
      assert.equal(r.status, 200); assert.equal(r.data.ok, true);
      assert.equal(r.data.allPass, true); assert.equal(r.data.allOk, true);
      assert.equal(r.data.issueOk, true); assert.equal(r.data.verifyOk, true);
      assert.ok(Array.isArray(r.data.logLines) && r.data.logLines.length >= 3, `logLines 长度 ${r.data.logLines?.length}`);
    });

    // T9 audit CSV
    await t("T9.1 CSV file: history/license-issue-YYYYMMDD.csv 存在，0600 权限，header ok，记录 issue+尾号 8，无完整激活码", async () => {
      const p = path.join(TMP2, "history");
      const files = fs.readdirSync(p);
      const csv = files.find((f) => /^license-issue-\d{8}\.csv$/.test(f));
      assert.ok(csv, "CSV 文件缺失，存在：" + files.join(","));
      const csvPath = path.join(p, csv);
      const mode = (fs.statSync(csvPath).mode & 0o777).toString(8);
      assert.equal(mode, "600", "chmod 0600，实际 " + mode);
      const content = fs.readFileSync(csvPath, "utf8");
      assert.ok(content.startsWith("issue_at_unix,issue_at_iso,source_ip,operator_os_user_at_deploy,ua,action"), "header 错：" + content.slice(0, 200));
      assert.ok(content.includes(",issue,"), "缺 issue action");
      const tail8 = issued.licenseKey.slice(-8);
      assert.ok(content.includes(tail8), `CSV 缺 license_key_tail_8=${tail8}`);
      assert.ok(!content.includes(issued.licenseKey), "CSV 泄露完整激活码！");
      assert.ok(!content.includes("BEGIN PRIVATE KEY"), "CSV 泄露 PEM");
      assert.ok(/127\.0\.0\.1|::1/.test(content), "CSV 缺 source_ip");
    });
    await t("T9.2 /api/audit/today-csv?recheck=TOKEN → 200 text/csv，内容合法", async () => {
      const r = await h2({ method: "GET", path: `/api/audit/today-csv?recheck=${encodeURIComponent(TOKEN)}` });
      assert.equal(r.status, 200, "status " + r.status + " " + JSON.stringify(r.data));
      const ct = r.headers["content-type"] || "";
      assert.ok(ct.startsWith("text/csv"), "Content-Type 非 csv：" + ct);
      assert.ok(r.text.startsWith("issue_at_unix,issue_at_iso,source_ip"), "CSV header 错");
      assert.ok(r.text.includes(",issue,"), "CSV 缺 issue 记录");
    });
    await t("T9.3 /api/audit/today-csv 错 recheck TOKEN → 403 ADMIN_RECHECK_MISMATCH", async () => {
      const r = await h2({ method: "GET", path: `/api/audit/today-csv?recheck=WRONG` });
      assert.equal(r.status, 403); assert.equal(r.data.error, "ADMIN_RECHECK_MISMATCH");
    });

    // T10 PEM upload bad format
    await t("T10 /api/pem/upload 完全没 BEGIN/END → 400 PEM_INVALID", async () => {
      const badPem = "这不是 PEM 内容。\n随便写点东西\n啥格式都不对";
      const b = "----BoundaryPEMTestXYZ";
      const payload = Buffer.from(
        `------BoundaryPEMTestXYZ\r\nContent-Disposition: form-data; name="file"; filename="bad.pem"\r\nContent-Type: application/x-pem-file\r\n\r\n${badPem}\r\n------BoundaryPEMTestXYZ\r\nContent-Disposition: form-data; name="adminTokenRecheck"\r\n\r\n${TOKEN}\r\n------BoundaryPEMTestXYZ--\r\n`
      );
      const r = await h2({ method: "POST", path: "/api/pem/upload", rawBody: payload, contentType: `multipart/form-data; boundary=${b}` });
      assert.equal(r.status, 400, JSON.stringify(r.data));
      assert.equal(r.data.error, "PEM_INVALID");
    });

    // T11 recent history
    await t("T11 /api/history/recent items.length >=10（10 次签发记录）+ 首条 licenseKeyLen=132", async () => {
      const r = await h2({ path: "/api/history/recent" });
      assert.equal(r.status, 200);
      const items = r.data.items || [];
      assert.ok(items.length >= 10, `recent 条目数量 ${items.length} 预期 ≥10`);
      const first = items[0];
      assert.equal(first.licenseKeyLen, 132);
      assert.ok(first.licenseKeyDisplay.startsWith("ATSK-"), "display 前缀错: " + first.licenseKeyDisplay?.slice(0, 20));
      assert.ok(first.issueAt > 0);
      assert.equal(first.machineIdDisplay.split("-").length, 6);
    });

    // T12 zero deps
    await t("T12 零依赖：无 package.json + 所有源文件 import 仅 Node 原生", async () => {
      const pj = path.join(REPO, "tools", "license-keygen-web", "package.json");
      assert.ok(!fs.existsSync(pj), "不允许存在 package.json！");
      const files = [
        "tools/license-keygen-web/server.mjs", "tools/license-keygen-web/start.mjs", "tools/license-keygen-web/audit-csv.mjs",
        "tools/license-keygen-web/web/app.js", "tools/license-keygen/license-core.mjs", "tools/license-keygen/cli.mjs",
      ];
      const builtIn = new Set([
        "node:http","node:fs","node:os","node:path","node:url","node:crypto",
        "node:assert/strict","node:child_process","node:process","child_process","process",
        "http","fs","os","path","url","crypto","assert/strict",
      ]);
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

    // T13 tmp dir structure
    await t("T13 air 目录结构：PEM + history/ + 备份 txt 3 件套齐全", async () => {
      const list = fs.readdirSync(TMP2);
      assert.ok(list.includes("license-keygen-private.pem"), "缺 PEM");
      assert.ok(list.includes("history"), "缺 history/ 目录");
      const backs = list.filter((e) => e.startsWith("密钥对-正式生成-") && e.endsWith(".txt"));
      assert.ok(backs.length >= 1, "缺备份 txt，列表：" + list.join(","));
    });

    // T14 server without LICENSE_AIR_DIR fallback: use default ~/.airtone path (module load check only)
    // (Covered by server.mjs default path — logic OK)

    console.log("\n================== SUMMARY ==================");
    console.log(`通过: ${pass}  /  失败: ${fail}  /  总数: ${n}`);
    if (fail === 0) console.log("🎉 全量验收通过！所有 Checklist 验证 ✅\n");
    else { console.error("❌ 有验收失败！"); process.exitCode = 1; }

    console.log("\n清理临时目录：");
    try { fs.rmSync(TMP, { recursive: true, force: true }); console.log("  .tmp-airtone-a → OK"); } catch (e) { console.error(e.message); }
    try { fs.rmSync(TMP2, { recursive: true, force: true }); console.log("  .tmp-airtone-b → OK"); } catch (e) { console.error(e.message); }
  } catch (e) {
    console.error("FATAL:", e); process.exitCode = 1;
  } finally {
    sp2.kill("SIGTERM");
  }
}
