#!/usr/bin/env node
"use strict";
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const cp = require("node:child_process");
const http = require("node:http");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT) || 4580;
const API_DIST = path.resolve(__dirname, "..", "apps", "api", "dist", "main.js");
const BASE = `http://127.0.0.1:${PORT}`;
const POLL_TIMEOUT_MS = Number(process.env.POLL_TIMEOUT_MS) || 300_000;
const POLL_INTERVAL_MS = 1_000;

const tmpRoot = fs.realpathSync(os.tmpdir());
const dataDir = path.join(tmpRoot, "airtone-studio", "data");
const exportDir = path.join(tmpRoot, "airtone-studio", "exports");
const uploadDir = path.join(tmpRoot, "airtone-studio", "uploads");
const projectDir = path.join(tmpRoot, "airtone-studio", "projects");
const backupDir = path.join(tmpRoot, "airtone-studio", "backups");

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

const SAMPLE_RATE = 44100;
const DURATION_SEC = Number(process.env.LYRICS_FIXTURE_SEC) || 6;
const SEED = 41729 >>> 0;

function mkSineWav(outputPath, freqHz = 440, sec = DURATION_SEC) {
  const samples = Math.round(SAMPLE_RATE * sec);
  let t = 0;
  const dt = 1 / SAMPLE_RATE;
  let state = SEED;
  const rand = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const buffer = Buffer.alloc(44 + samples * 2 * 2);
  let o = 0;
  const write16 = (v) => { buffer[o++] = v & 0xff; buffer[o++] = (v >> 8) & 0xff; };
  const write32 = (v) => { buffer.writeUInt32LE(v, o); o += 4; };
  const writeStr = (s) => { for (const c of s) buffer[o++] = c.charCodeAt(0); };
  writeStr("RIFF"); write32(36 + samples * 4); writeStr("WAVE"); writeStr("fmt ");
  write32(16); buffer[o++] = 1; buffer[o++] = 0; write16(2); write32(44100);
  write32(44100 * 4); write16(4); write16(16); writeStr("data"); write32(samples * 4);
  for (let i = 0; i < samples; i++) {
    const env = (i < 22050) ? (i / 22050) : 1;
    const sample = env * Math.sin(2 * Math.PI * freqHz * t) * 0.6 + (rand() * 2 - 1) * 0.02;
    const s16 = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    write16(s16); write16(s16);
    t += dt;
  }
  fs.writeFileSync(outputPath, buffer);
  return buffer.length;
}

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
  const boundary = "----AirToneLyricsE2E" + crypto.randomBytes(8).toString("hex");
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

function assertUtf8Bom(buf, label) {
  if (buf[0] !== 0xef || buf[1] !== 0xbb || buf[2] !== 0xbf) {
    throw new Error(`${label}: missing UTF-8 BOM, got first 3 bytes=${[buf[0], buf[1], buf[2]].join(",")}`);
  }
}

function assertContains(buf, needle, label) {
  if (buf.indexOf(needle) === -1) {
    throw new Error(`${label}: expected to contain "${needle}", actual content preview:\n${buf.toString("utf8").slice(0, 500)}`);
  }
}

async function main() {
  let apiProc = null;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(exportDir, { recursive: true });
    fs.mkdirSync(uploadDir, { recursive: true });

    process.stdout.write(`[1/7] Start API subprocess (dist=${API_DIST}, port=${PORT})\n`);
    if (!fs.existsSync(API_DIST)) throw new Error(`API dist missing at ${API_DIST}, please run: cd apps/api && pnpm build`);
    apiProc = cp.spawn(process.execPath, [API_DIST], {
      env: ENV,
      stdio: ["ignore", "pipe", "pipe"],
    });
    apiProc.stdout.on("data", () => {});
    apiProc.stderr.on("data", () => {});
    apiProc.on("error", (e) => { process.stderr.write(`[api error] ${e.message}\n`); });

    const pingDeadline = Date.now() + 25_000;
    let pingOk = false;
    while (Date.now() < pingDeadline) {
      try {
        const r = await request("GET", "/api/diagnostics/ping", { timeout: 1500 });
        if (r.status === 200 && r.body.toString().includes(`"pong"`)) { pingOk = true; break; }
      } catch {}
      await sleep(250);
    }
    if (!pingOk) throw new Error("API did not become ready in time");
    process.stdout.write("[2/7] API ping OK; GET /api/lyrics/models/status\n");

    const mList = await request("GET", "/api/lyrics/models/status", { timeout: 10_000 });
    if (mList.status !== 200) throw new Error(`models/status HTTP ${mList.status}: ${mList.body.toString().slice(0, 400)}`);
    let models;
    try { models = JSON.parse(mList.body.toString()); }
    catch (e) { throw new Error(`models/status not JSON: ${mList.body.toString().slice(0, 300)}`); }
    if (!Array.isArray(models)) throw new Error(`models/status must be array: ${mList.body.toString().slice(0, 300)}`);
    process.stdout.write(`      total models=${models.length}\n`);
    const anyReady = models.some(s => s.status === "ready");
    if (!anyReady) {
      process.stdout.write(
        "      ⚠ No lyrics model is ready yet. E2E can't transcode fixture until at least one model (tiny/base/small) is downloaded.\n" +
        "      Please: POST /api/lyrics/models/base/download {mirror:true} via the Settings UI or:\n" +
        `         curl -X POST ${BASE}/api/lyrics/models/base/download -H 'Content-Type: application/json' -d '{"mirror":true}'\n`
      );
      process.stdout.write("[SKIP step 3..7: no model ready]\n");
      process.exitCode = 2;
      return;
    }
    const readyModel = models.find(s => s.status === "ready");
    if (!readyModel) {
      process.stdout.write("[SKIP step 3..7: no model ready (inconsistent anyReady flag)]\n");
      process.exitCode = 2;
      return;
    }
    process.stdout.write(`      using ready model=${readyModel.model} size=${readyModel.size_bytes}\n`);

    process.stdout.write("[3/7] Generate WAV fixture + POST /api/lyrics/upload\n");
    const tmpDir = fs.mkdtempSync(path.join(tmpRoot, "airtone-lyrics-e2e-"));
    const fxPath = path.join(tmpDir, "lyrics_fixture.wav");
    const wavLen = mkSineWav(fxPath, 440, DURATION_SEC);
    const wavBuf = fs.readFileSync(fxPath);
    const form = multipartForm("file", "lyrics_fixture.wav", wavBuf, "audio/wav");
    const up = await request("POST", "/api/lyrics/upload", {
      headers: {
        "Content-Type": form.contentType,
        "Content-Length": String(form.body.length),
      },
      body: form.body,
      timeout: 30_000,
    });
    if (up.status !== 200 && up.status !== 201) {
      throw new Error(`upload failed: HTTP ${up.status}: ${up.body.toString().slice(0, 400)}`);
    }
    let uploadJson;
    try { uploadJson = JSON.parse(up.body.toString()); }
    catch (e) { throw new Error(`upload not JSON: ${up.body.toString().slice(0, 300)}`); }
    if (!uploadJson.input_object_key) throw new Error(`upload missing input_object_key: ${JSON.stringify(uploadJson)}`);
    process.stdout.write(`      input_object_key=${String(uploadJson.input_object_key).slice(-64)} wav_bytes=${wavLen}\n`);

    process.stdout.write("[4/7] POST /api/lyrics/create (BullMQ memory job)\n");
    const createBody = JSON.stringify({
      title: "[e2e] Lyrics HTTP",
      input_object_key: uploadJson.input_object_key,
      payload: {
        model: readyModel.model,
        language: null,
        timestamp_granularity: "word",
        punctuation: true,
        vad_mode: "none",
        vad_threshold: -35,
        initial_prompt: "",
      },
    });
    const cr = await request("POST", "/api/lyrics/create", {
      headers: { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(createBody)) },
      body: createBody,
      timeout: 30_000,
    });
    if (cr.status !== 200) throw new Error(`create HTTP ${cr.status}: ${cr.body.toString().slice(0, 500)}`);
    let createJson;
    try { createJson = JSON.parse(cr.body.toString()); }
    catch (e) { throw new Error(`create not JSON: ${cr.body.toString().slice(0, 300)}`); }
    const taskId = createJson.taskId;
    if (!taskId) throw new Error(`create missing taskId: ${JSON.stringify(createJson)}`);
    process.stdout.write(`      taskId=${taskId}\n`);

    process.stdout.write(`[5/7] Poll GET /api/tasks/${taskId} until completed (timeout=${POLL_TIMEOUT_MS/1000}s)\n`);
    const pollDeadline = Date.now() + POLL_TIMEOUT_MS;
    let task = null;
    let attempt = 0;
    while (Date.now() < pollDeadline) {
      attempt++;
      const tr = await request("GET", `/api/tasks/${taskId}`, { timeout: 5000 });
      if (tr.status !== 200) {
        process.stderr.write(`  poll ${attempt}: HTTP ${tr.status}: ${tr.body.toString().slice(0, 200)}\n`);
      } else {
        try { task = JSON.parse(tr.body.toString()); } catch { task = null; }
        const s = task?.status;
        const p = (task?.progress ?? "?");
        const cs = task?.current_step ?? "?";
        process.stdout.write(`  poll ${attempt}: status=${s} progress=${p} step=${cs}\n`);
        if (s === "completed" || s === "failed") break;
      }
      await sleep(POLL_INTERVAL_MS);
    }
    if (!task) throw new Error("poll returned null");
    if (task.status === "failed") {
      throw new Error(`task failed: code=${task.error_code} msg=${task.error_message}`);
    }
    if (task.status !== "completed") throw new Error(`task not completed, status=${task.status}`);

    const reports = task.reports || {};
    const result = reports.lyrics_result;
    if (!result || !Array.isArray(result.segments)) {
      throw new Error(`reports.lyrics_result missing or invalid segments: ${JSON.stringify(reports).slice(0, 500)}`);
    }
    process.stdout.write(
      `      DONE: language=${result.language} duration=${result.duration_sec}s segments=${result.segments.length} full_text_bytes=${Buffer.byteLength(result.full_text || "")}\n`
    );
    const meta = reports.lyrics_engine_meta || {};
    process.stdout.write(
      `      meta: wall_ms=${meta.processing_wall_ms} realtime_factor=${meta.realtime_factor} avg_conf=${meta.avg_confidence} low_conf_ratio=${meta.low_confidence_ratio}\n`
    );
    const outputs = task.outputs || {};
    const fmts = ["lrc", "srt", "vtt", "json", "txt"];
    for (const f of fmts) {
      if (!outputs[f] || typeof outputs[f] !== "string" || !outputs[f].startsWith("/static/")) {
        throw new Error(`task.outputs.${f} missing or invalid URL: ${JSON.stringify(outputs[f])}`);
      }
    }

    process.stdout.write("[6/7] Download 5 formats + ZIP; verify UTF-8 BOM / format markers / ZIP central dir\n");
    const fmtSnap = {};
    for (const f of fmts) {
      const u = outputs[f];
      const r = await request("GET", u, { timeout: 30_000 });
      if (r.status !== 200) throw new Error(`${f} download HTTP ${r.status}`);
      if (r.body.length < 10) throw new Error(`${f} download too short (${r.body.length})`);
      fmtSnap[f] = r.body;
      process.stdout.write(`      ${f} ${r.body.length} bytes\n`);
      if (f !== "json") assertUtf8Bom(r.body, f);
      const body = f === "json" ? r.body : r.body.slice(3);
      if (f === "lrc") assertContains(body, "[", "lrc");
      if (f === "srt") {
        assertContains(body, "-->", "srt");
        if (body.indexOf(",") === -1) throw new Error("srt missing comma millis");
      }
      if (f === "vtt") assertContains(body.slice(0, 30), "WEBVTT", "vtt");
      if (f === "json") {
        let j;
        try { j = JSON.parse(body.toString("utf8")); }
        catch (e) { throw new Error("json export parse failed: " + e.message); }
        if (!Array.isArray(j.segments)) throw new Error("json export missing segments");
      }
    }
    const zipR = await request("GET", `/api/lyrics/tasks/${taskId}/download-zip`, { timeout: 60_000 });
    if (zipR.status !== 200) throw new Error(`zip download HTTP ${zipR.status}: ${zipR.body.toString().slice(0,300)}`);
    if (zipR.body.length < 200) throw new Error(`zip too short: ${zipR.body.length}`);
    const cd = zipR.body.readUInt32BE(zipR.body.length - 22 + 0) === 0x504b0102;
    if (!cd) throw new Error("zip missing central dir signature");
    process.stdout.write(`      zip ${zipR.body.length} bytes (central-dir=OK)\n`);

    process.stdout.write("[7/7] POST save-edits → re-download diff; POST restore-ai → bytes identical to first\n");
    const resultJson = JSON.parse(fmtSnap["json"].toString("utf8"));
    if (!resultJson.segments.length) throw new Error("no segments to edit");
    const editSeg0 = resultJson.segments[0];
    const origText = editSeg0.text;
    const editedText = "[E2E-EDIT] " + (origText || "hello world");
    editSeg0.text = editedText;
    editSeg0.confidence = 0.999;
    resultJson.full_text = [editedText, ...resultJson.segments.slice(1).map(s => s.text)].join(" ");
    const saveBody = JSON.stringify({
      lyrics_result: resultJson,
      note: "e2e save edits",
    });
    const saveR = await request("POST", `/api/lyrics/tasks/${taskId}/save-edits`, {
      headers: { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(saveBody)) },
      body: saveBody,
      timeout: 30_000,
    });
    if (saveR.status !== 200) throw new Error(`save-edits HTTP ${saveR.status}: ${saveR.body.toString().slice(0,400)}`);
    const jsonAfterEditR = await request("GET", outputs["json"], { timeout: 30_000 });
    if (jsonAfterEditR.status !== 200) throw new Error("re-download json after edit HTTP failed");
    const afterJson = JSON.parse(jsonAfterEditR.body.toString("utf8"));
    if (afterJson.segments[0].text !== editedText) {
      throw new Error(`save-edits not persisted: segment[0].text="${afterJson.segments[0].text}", expected="${editedText}"`);
    }
    process.stdout.write(`      save-edits persisted (seg0 new text len=${editedText.length})\n`);
    const restoreR = await request("POST", `/api/lyrics/tasks/${taskId}/restore-ai`, { timeout: 30_000 });
    if (restoreR.status !== 200) throw new Error(`restore-ai HTTP ${restoreR.status}: ${restoreR.body.toString().slice(0,400)}`);
    const jsonRestoredR = await request("GET", outputs["json"], { timeout: 30_000 });
    const restoredJson = JSON.parse(jsonRestoredR.body.toString("utf8"));
    if (restoredJson.segments[0].text !== origText) {
      throw new Error(`restore-ai failed: seg0 text="${restoredJson.segments[0].text}", expected original="${origText}"`);
    }
    process.stdout.write(`      restore-ai OK (seg0 text back to original len=${(origText||"").length})\n`);

    process.stdout.write(
      `\n=== LYRICS E2E OK === taskId=${taskId} fixture=${DURATION_SEC}s transcode_wall_ms=${meta.processing_wall_ms ?? "n/a"} zip=${zipR.body.length}B\n`
    );
    process.exitCode = 0;
  } catch (e) {
    process.stderr.write(`\n[LYRICS E2E FAILED] ${e instanceof Error ? e.stack || e.message : String(e)}\n`);
    process.exitCode = 1;
  } finally {
    if (apiProc && !apiProc.killed) {
      try {
        apiProc.kill();
        const to = setTimeout(() => { try { apiProc.kill("SIGKILL"); } catch {} }, 3000);
        to.unref?.();
      } catch {}
    }
  }
}

main();
