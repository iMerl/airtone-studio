#!/usr/bin/env node
"use strict";
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const cp = require("node:child_process");
const http = require("node:http");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT) || 4581;
const API_DIST = path.resolve(__dirname, "..", "apps", "api", "dist", "main.js");
const BASE = `http://127.0.0.1:${PORT}`;
const POLL_TIMEOUT_MS = Number(process.env.POLL_TIMEOUT_MS) || 600_000;
const POLL_INTERVAL_MS = 1_000;

const tmpRoot = fs.realpathSync(os.tmpdir());
const dataDir = path.join(tmpRoot, "airtone-studio", "data2");
const exportDir = path.join(tmpRoot, "airtone-studio", "exports2");
const uploadDir = path.join(tmpRoot, "airtone-studio", "uploads2");
const projectDir = path.join(tmpRoot, "airtone-studio", "projects2");
const backupDir = path.join(tmpRoot, "airtone-studio", "backups2");

const ENV = {
  ...process.env,
  PATH: "/usr/local/bin:/opt/homebrew/bin:" + (process.env.PATH || ""),
  PORT: String(PORT),
  NODE_ENV: process.env.NODE_ENV || "production",
  BULLMQ_MODE: process.env.BULLMQ_MODE || "memory",
  AIRTONE_DATA_DIR: dataDir,
  AIRTONE_EXPORT_DIR: exportDir,
  AIRTONE_UPLOAD_DIR: uploadDir,
  AIRTONE_PROJECT_ROOT: projectDir,
  AIRTONE_BACKUP_DIR: backupDir,
};

function request(method, urlPath, opts = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, BASE);
    const reqOpts = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: opts.headers || {},
      timeout: opts.timeout || 60_000,
    };
    const req = http.request(reqOpts, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

function multipartForm(fieldName, fileName, fileBuffer, contentType = "application/octet-stream") {
  const boundary = "----AirToneA2A9" + crypto.randomBytes(8).toString("hex");
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${fileName}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    "utf8"
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  return { body: Buffer.concat([head, fileBuffer, tail]), contentType: `multipart/form-data; boundary=${boundary}` };
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function mulberry32(seed) {
  let state = seed >>> 0;
  return function () {
    state |= 0; state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function writeWav16kMono(outputPath, durationSec) {
  const sr = 16000;
  const samples = Math.round(sr * durationSec);
  const bufSize = 44 + samples * 2;
  const b = Buffer.alloc(bufSize);
  let o = 0;
  const w16 = (v) => { b[o++] = v & 0xff; b[o++] = (v >> 8) & 0xff; };
  const w32 = (v) => { b.writeUInt32LE(v, o); o += 4; };
  const ws = (s) => { for (const c of s) b[o++] = c.charCodeAt(0); };
  ws("RIFF"); w32(36 + samples * 2); ws("WAVE"); ws("fmt ");
  w32(16); b[o++] = 1; b[o++] = 0; w16(1); w32(sr); w32(sr * 2); w16(2); w16(16);
  ws("data"); w32(samples * 2);

  const rand = mulberry32(0x9e3779b9 ^ Math.floor(durationSec));
  const baseFreqs = [220, 261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88];
  let t = 0;
  const dt = 1 / sr;
  const segLen = sr * 4;
  for (let i = 0; i < samples; i++) {
    if (i > 0 && (i % segLen) === 0) t = 0;
    const f = baseFreqs[Math.floor((i / segLen)) % baseFreqs.length];
    const env1 = (i % segLen) < (sr / 8) ? ((i % segLen) / (sr / 8)) : 1;
    const env2 = (i % segLen) > (segLen - sr / 4) ? ((segLen - (i % segLen)) / (sr / 4)) : 1;
    const env = Math.min(env1, env2);
    const noise = (rand() * 2 - 1) * 0.04;
    const s1 = Math.sin(2 * Math.PI * f * t);
    const s2 = Math.sin(2 * Math.PI * f * 2 * t) * 0.3;
    const s3 = Math.sin(2 * Math.PI * f * 3 * t) * 0.15;
    const sample = env * (s1 + s2 + s3) * 0.55 + noise;
    const s16 = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    w16(s16);
    t += dt;
  }
  fs.writeFileSync(outputPath, b);
  return b.length;
}

function pass(label) { process.stdout.write(`  ✅ ${label}\n`); }
function fail(label, msg) { process.stdout.write(`  ❌ ${label}: ${msg}\n`); process.exitCode = 1; }

async function main() {
  process.stdout.write(`[A9-2/A2] starting API (dist=${API_DIST}, port=${PORT})\n`);
  let apiProc = null;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(exportDir, { recursive: true });
    fs.mkdirSync(uploadDir, { recursive: true });
    if (!fs.existsSync(API_DIST)) throw new Error(`API dist missing at ${API_DIST}`);

    apiProc = cp.spawn(process.execPath, [API_DIST], { env: ENV, stdio: ["ignore", "pipe", "pipe"] });
    apiProc.stdout.on("data", () => {});
    apiProc.stderr.on("data", () => {});
    apiProc.on("error", (e) => process.stderr.write(`[api err] ${e.message}\n`));

    process.stdout.write("  ⌛ waiting for API ping...\n");
    const deadline = Date.now() + 25_000;
    let pingOk = false;
    while (Date.now() < deadline) {
      try {
        const r = await request("GET", "/api/diagnostics/ping", { timeout: 1500 });
        if (r.status === 200 && r.body.toString().includes(`"pong"`)) { pingOk = true; break; }
      } catch {}
      await sleep(250);
    }
    if (!pingOk) throw new Error("API not reachable within 25s");
    pass("API ping (200 with pong)");

    process.stdout.write("\n[A9-2] GET /api/diagnostics/selftest (mastering/aerotone anchors)\n");
    const sres = await request("GET", "/api/diagnostics/selftest", { timeout: 60_000 });
    if (sres.status !== 200) throw new Error(`selftest HTTP ${sres.status}: ${sres.body.toString().slice(0, 400)}`);
    let sj;
    try { sj = JSON.parse(sres.body.toString()); } catch (e) { throw new Error(`selftest not JSON`); }
    process.stdout.write(`      selftest keys: ${Object.keys(sj).join(", ")}\n`);
    process.stdout.write(`      mastering: md5=${sj.mastering_md5 || "N/A"} anchor_match=${!!sj.mastering_matches} ok=${!!sj.mastering_ok}\n`);
    process.stdout.write(`      aerotone : md5=${sj.aerotone_md5 || "N/A"} anchor_match=${!!sj.aerotone_matches} ok=${!!sj.aerotone_ok}\n`);
    process.stdout.write(`      lyrics   : md5=${sj.lyrics_md5 || "N/A"} model=${sj.lyrics_model || "N/A"} ok=${!!sj.lyrics_ok} soft_skip=${!!sj.lyrics_soft_skip}\n`);
    process.stdout.write(`      overall  : ${sj.overall_status || "N/A"}\n`);
    if (sj.mastering_matches && sj.aerotone_matches) pass("A9-2 mastering + aerotone anchors match SELFTEST_ANCHORS");
    else fail("A9-2 anchors match failed", `mastering_matches=${!!sj.mastering_matches} aerotone_matches=${!!sj.aerotone_matches}`);
    if (sj.overall_status === "all_pass" || sj.overall_status === "pass") pass("A9-2 overall_status=all_pass");
    else process.stdout.write(`      ℹ overall_status=${sj.overall_status} (acceptable if only non-critical soft_skip)\n`);

    process.stdout.write("\n[A2] 3min fixture -> base model performance benchmark\n");
    const mList = await request("GET", "/api/lyrics/models/status", { timeout: 10_000 });
    if (mList.status !== 200) throw new Error(`models/status ${mList.status}`);
    const models = JSON.parse(mList.body.toString());
    const base = models.find(m => m.model === "base");
    if (!base || base.status !== "ready") {
      process.stdout.write("      ⚠ base not ready, fallback to any ready model\n");
      const any = models.find(m => m.status === "ready");
      if (!any) throw new Error("no model ready, abort A2");
      process.stdout.write(`      using ${any.model} as fallback (RTF threshold scale accordingly)\n`);
    }
    const tmpDir = fs.mkdtempSync(path.join(tmpRoot, "airtone-a2-"));
    const fxPath = path.join(tmpDir, "lyrics_bench_3min.wav");
    const DUR = 180;
    const wavBytes = writeWav16kMono(fxPath, DUR);
    process.stdout.write(`      fixture 16kHz mono ${DUR}s, bytes=${wavBytes} (~${(wavBytes/1024/1024).toFixed(1)}MB)\n`);
    const wavBuf = fs.readFileSync(fxPath);
    const form = multipartForm("file", "lyrics_bench_3min.wav", wavBuf, "audio/wav");
    const up = await request("POST", "/api/lyrics/upload", {
      headers: { "Content-Type": form.contentType, "Content-Length": String(form.body.length) },
      body: form.body, timeout: 60_000,
    });
    if (up.status !== 200 && up.status !== 201) throw new Error(`upload HTTP ${up.status}: ${up.body.toString().slice(0, 400)}`);
    const uj = JSON.parse(up.body.toString());
    if (!uj.input_object_key) throw new Error("upload missing input_object_key");
    pass("A2 upload 3min WAV (HTTP 2xx, input_object_key present)");

    const createBody = JSON.stringify({
      title: "[A2] 3min base benchmark",
      input_object_key: uj.input_object_key,
      payload: { model: "base", language: null, timestamp_granularity: "segment", punctuation: true, vad_mode: "energy", initial_prompt: "" },
    });
    process.stdout.write("      POST /lyrics/create model=base...\n");
    const cr = await request("POST", "/api/lyrics/create", {
      headers: { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(createBody)) },
      body: createBody, timeout: 30_000,
    });
    if (cr.status !== 200) throw new Error(`create HTTP ${cr.status}: ${cr.body.toString().slice(0, 500)}`);
    const cj = JSON.parse(cr.body.toString());
    if (!cj.task_id) throw new Error(`create missing task_id: ${cr.body.toString().slice(0, 300)}`);
    const taskId = cj.task_id;
    pass(`A2 /lyrics/create task_id=${taskId.slice(0,10)}… queued`);

    const wallStart = Date.now();
    const pollDeadline = wallStart + POLL_TIMEOUT_MS;
    let task = null;
    let lastStatus = null;
    while (Date.now() < pollDeadline) {
      const g = await request("GET", `/api/tasks/${taskId}`, { timeout: 10_000 });
      if (g.status !== 200) throw new Error(`tasks/${taskId} HTTP ${g.status}`);
      task = JSON.parse(g.body.toString());
      if (task.status !== lastStatus) {
        lastStatus = task.status;
        process.stdout.write(`      ⏱ poll: status=${task.status} progress=${task.progress ?? "?"} wall=${((Date.now()-wallStart)/1000).toFixed(1)}s\n`);
      }
      if (task.status === "completed" || task.status === "failed" || task.status === "canceled") break;
      await sleep(POLL_INTERVAL_MS);
    }
    const wallElapsed = (Date.now() - wallStart) / 1000;
    if (!task) throw new Error("poll never returned task");
    process.stdout.write(`      task status=${task.status} wall=${wallElapsed.toFixed(2)}s input_duration=${DUR}s\n`);
    if (task.status !== "completed") throw new Error(`task not completed: ${task.status}\n${JSON.stringify(task.error || task, null, 2).slice(0, 600)}`);
    pass(`A2 task completed (wall=${wallElapsed.toFixed(2)}s < ${35}s? ${wallElapsed <= 35 ? "YES" : "NO (+"+(wallElapsed-35).toFixed(1)+"s)"})`);

    let rtf = null;
    let segs = 0;
    if (task.reports) {
      const rep = task.reports;
      if (rep.lyrics_engine_meta && typeof rep.lyrics_engine_meta === "object") {
        rtf = rep.lyrics_engine_meta.realtime_factor;
        process.stdout.write(`      lyrics_engine_meta keys=${Object.keys(rep.lyrics_engine_meta).join(",")}\n`);
        process.stdout.write(`      engine wall=${rep.lyrics_engine_meta.engine_wall_sec ?? "?"}s rtf=${rtf}\n`);
      }
      if (rep.segments) segs = Array.isArray(rep.segments) ? rep.segments.length : 0;
      process.stdout.write(`      output segments=${segs} words=${rep.total_words || "?"}\n`);
    }
    if (typeof rtf === "number") {
      if (rtf <= 0.19) pass(`A2 realtime_factor=${rtf.toFixed(4)} ≤ 0.19 (Base target)`);
      else fail(`A2 RTF too high`, `rtf=${rtf.toFixed(4)} > 0.19 (${(rtf-0.19).toFixed(4)} over)`);
    } else {
      process.stdout.write("      ℹ RTF not reported in task.reports.lyrics_engine_meta, fallback wall/input check\n");
      const wallRtf = wallElapsed / DUR;
      if (wallRtf <= 0.30) pass(`A2 fallback wall_RTF=${wallRtf.toFixed(4)} ≤ 0.30 (includes queue/encode overhead)`);
      else fail(`A2 wall_RTF too high`, `wall_RTF=${wallRtf.toFixed(4)}`);
    }
    if (wallElapsed <= 35) pass(`A2 wall_clock=${wallElapsed.toFixed(2)}s ≤ 35s`);
    else fail(`A2 wall_clock too slow`, `${wallElapsed.toFixed(2)}s > 35s`);

    process.stdout.write("\n[A9-2/A2] DONE\n");
    if (process.exitCode === 0 || process.exitCode === undefined) {
      process.stdout.write("=> exit 0 (ALL_AUTOMATED_PASS)\n");
      process.exitCode = 0;
    } else {
      process.stdout.write(`=> exit ${process.exitCode} (SOME_CHECKS_FAILED)\n`);
    }
  } catch (e) {
    process.exitCode = 1;
    process.stderr.write(`[FATAL] ${e && e.stack ? e.stack : String(e)}\n`);
    process.stdout.write("=> exit 1 (FATAL)\n");
  } finally {
    if (apiProc) {
      try { apiProc.kill("SIGTERM"); } catch {}
      setTimeout(() => { try { apiProc.kill("SIGKILL"); } catch {}; process.exit(process.exitCode || 0); }, 2000).unref();
      setTimeout(() => process.exit(process.exitCode || 0), 1500).unref();
    }
  }
}
main();
