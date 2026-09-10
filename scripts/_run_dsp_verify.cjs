#!/usr/bin/env node
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

const CWD = path.resolve(__dirname, "..");
const API_LOG = path.resolve(__dirname, "launch-api-wrapper.log");
const E2E_LOG = path.resolve(__dirname, "dsp-verify-result.log");
const BASE = "http://127.0.0.1:4000";

function getJson(url, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ method: "GET", hostname: u.hostname, port: u.port, path: u.pathname + u.search, timeout: timeoutMs }, (res) => {
      let data = "";
      res.on("data", (c) => data += c.toString());
      res.on("end", () => resolve({ statusCode: res.statusCode, headers: res.headers, data }));
    });
    req.on("timeout", () => { req.destroy(new Error("timeout")); });
    req.on("error", reject);
    req.end();
  });
}
function waitFor(cond, intervalMs = 500, timeoutMs = 60000) {
  const t0 = Date.now();
  return new Promise(async (resolve, reject) => {
    while (true) {
      if (Date.now() - t0 > timeoutMs) return reject(new Error("waitFor timeout"));
      try {
        if (await cond()) return resolve();
      } catch {}
      await new Promise(r => setTimeout(r, intervalMs));
    }
  });
}

const apiLogFd = fs.openSync(API_LOG, "w");
console.log("[verify] spawning API... log ->", API_LOG);
const api = spawn(process.execPath, ["scripts/launch-api-wrapper.cjs"], {
  cwd: CWD,
  stdio: ["ignore", apiLogFd, apiLogFd],
});
api.on("exit", (code, sig) => console.log("[verify] API exit code=", code, "sig=", sig));

(async () => {
  try {
    await waitFor(async () => {
      try {
        const r = await getJson(`${BASE}/api/diagnostics/ping`, 2000);
        return r.statusCode === 200;
      } catch { return false; }
    }, 400, 90000);
    console.log("[verify] API listening OK");
    const ping = await getJson(`${BASE}/api/diagnostics/ping`);
    console.log("[verify] ping =", ping.data);
    const ms = await getJson(`${BASE}/api/lyrics/models/status`);
    console.log("[verify] models HTTP", ms.statusCode, ms.data?.slice(0,200));
    const selftest = await getJson(`${BASE}/api/diagnostics/selftest`, 45000);
    console.log("[verify] selftest HTTP", selftest.statusCode);
    console.log("[verify] selftest tail 1.5k =", selftest.data?.slice(-1500));

    const e2eLogFd = fs.openSync(E2E_LOG, "w");
    console.log("[verify] spawning e2e DSP verification... log ->", E2E_LOG);
    const proc = spawn(process.execPath, ["scripts/e2e-fix-download-one-shot.cjs"], {
      cwd: CWD, stdio: ["ignore", e2eLogFd, e2eLogFd],
    });
    proc.on("exit", (code, sig) => {
      fs.closeSync(e2eLogFd);
      console.log(`[verify] e2e exit=${code} sig=${sig}`);
      const e2e = fs.readFileSync(E2E_LOG, "utf8").split(/\n/).slice(-80).join("\n");
      const apiTail = fs.readFileSync(API_LOG, "utf8").split(/\n/).slice(-80).join("\n");
      console.log("\n==== E2E tail ====\n" + e2e);
      console.log("\n==== API tail ====\n" + apiTail);
      try { api.kill("SIGTERM"); } catch {}
      process.exit(code == null ? 1 : code);
    });
  } catch (e) {
    console.error("[verify] FAIL:", e);
    try { api.kill("SIGTERM"); } catch {}
    process.exit(2);
  }
})();
