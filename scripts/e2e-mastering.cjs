#!/usr/bin/env node
"use strict";
const path = require("node:path");
const fs = require("node:fs");
const cp = require("node:child_process");
const http = require("node:http");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT) || 4577;
const API_DIST = path.resolve(__dirname, "..", "apps", "api", "dist", "main.js");
const BASE = `http://127.0.0.1:${PORT}`;
const POLL_TIMEOUT_MS = 180_000;
const POLL_INTERVAL_MS = 1_000;

const ENV = {
  ...process.env,
  PATH: "/usr/local/bin:/opt/homebrew/bin:" + (process.env.PATH || ""),
  PORT: String(PORT),
  NODE_ENV: process.env.NODE_ENV || "production",
  BULLMQ_MODE: process.env.BULLMQ_MODE || "memory",
  AIRTONE_DATA_DIR: process.env.AIRTONE_DATA_DIR || "/tmp/airtone-studio/data",
  AIRTONE_EXPORT_DIR: process.env.AIRTONE_EXPORT_DIR || "/tmp/airtone-studio/exports",
  AIRTONE_UPLOAD_DIR: process.env.AIRTONE_UPLOAD_DIR || "/tmp/airtone-studio/uploads",
  AIRTONE_PROJECT_ROOT: process.env.AIRTONE_PROJECT_ROOT || "/tmp/airtone-studio/projects",
  AIRTONE_BACKUP_DIR: process.env.AIRTONE_BACKUP_DIR || "/tmp/airtone-studio/backups",
};

const SAMPLE_RATE = 44100;
const DURATION_SEC = 1;
const SEED = 12345 >>> 0;

function mkDryWav(outputPath) {
  const samples = SAMPLE_RATE * DURATION_SEC;
  let state = SEED;
  const random = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const buffer = Buffer.alloc(44 + samples * 2 * 2);
  let o = 0;
  const write16 = (v) => {
    buffer[o++] = v & 0xff;
    buffer[o++] = (v >> 8) & 0xff;
  };
  const write32 = (v) => {
    buffer.writeUInt32LE(v, o);
    o += 4;
  };
  const writeStr = (s) => {
    for (const c of s) buffer[o++] = c.charCodeAt(0);
  };
  writeStr("RIFF");
  write32(36 + samples * 4);
  writeStr("WAVE");
  writeStr("fmt ");
  write32(16);
  buffer[o++] = 1;
  buffer[o++] = 0;
  write16(2);
  write32(44100);
  write32(44100 * 4);
  write16(4);
  write16(16);
  writeStr("data");
  write32(samples * 4);
  for (let i = 0; i < samples; i++) {
    const l = Math.max(-1, Math.min(1, random() * 2 - 1));
    const r = Math.max(-1, Math.min(1, random() * 2 - 1));
    write16(Math.round(l * 32767));
    write16(Math.round(r * 32767));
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
      res.on("end", () => {
        const body = Buffer.concat(chunks);
        resolve({ status: res.statusCode, headers: res.headers, body });
      });
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("timeout"));
    });
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

function multipartForm(fieldName, fileName, fileBuffer, contentType = "application/octet-stream") {
  const boundary = "----AirToneE2E" + crypto.randomBytes(8).toString("hex");
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${fileName}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    "utf8"
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  return { body: Buffer.concat([head, fileBuffer, tail]), contentType: `multipart/form-data; boundary=${boundary}` };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  let apiProc = null;
  try {
    fs.mkdirSync(ENV.AIRTONE_EXPORT_DIR, { recursive: true });
    fs.mkdirSync(ENV.AIRTONE_UPLOAD_DIR, { recursive: true });

    process.stdout.write(`[1/6] Start API subprocess: ${API_DIST}\n`);
    if (!fs.existsSync(API_DIST)) throw new Error(`API dist missing at ${API_DIST}`);
    apiProc = cp.spawn(process.execPath, [API_DIST], {
      env: ENV,
      stdio: ["ignore", "pipe", "pipe"],
    });
    apiProc.stdout.on("data", () => {});
    apiProc.stderr.on("data", () => {});
    apiProc.on("error", (e) => {
      process.stderr.write(`[api error] ${e.message}\n`);
    });

    const deadline = Date.now() + 20_000;
    let pingOk = false;
    while (Date.now() < deadline) {
      try {
        const r = await request("GET", "/api/diagnostics/ping", { timeout: 1500 });
        if (r.status === 200 && r.body.toString().includes(`"pong"`)) {
          pingOk = true;
          process.stdout.write(`[2/6] API ping OK at t=${Date.now() - (apiProc.spawnfile ? 0 : 0)}ms\n`);
          break;
        }
      } catch {}
      await sleep(250);
    }
    if (!pingOk) throw new Error("API did not become ready in time");

    process.stdout.write("[3/6] Generate deterministic dry WAV and POST /api/upload/generic\n");
    const tmpDir = fs.mkdtempSync("/tmp/airtone-e2e-");
    const dryPath = path.join(tmpDir, "dry_e2e.wav");
    const wavSize = mkDryWav(dryPath);
    const wavBuf = fs.readFileSync(dryPath);
    const form = multipartForm("file", "dry_e2e.wav", wavBuf, "audio/wav");
    const up = await request("POST", "/api/upload/generic", {
      headers: {
        "Content-Type": form.contentType,
        "Content-Length": String(form.body.length),
      },
      body: form.body,
      timeout: 30_000,
    });
    if (up.status !== 200 && up.status !== 201) {
      throw new Error(`upload failed: HTTP ${up.status}: ${up.body.toString().slice(0, 300)}`);
    }
    let uploadJson;
    try { uploadJson = JSON.parse(up.body.toString()); }
    catch (e) { throw new Error(`upload response not JSON: ${up.body.toString().slice(0, 200)}`); }
    if (!uploadJson.input_object_key || !uploadJson.size) throw new Error(`bad upload response: ${JSON.stringify(uploadJson)}`);
    process.stdout.write(`      uploaded -> size=${uploadJson.size} input_object_key=${String(uploadJson.input_object_key).slice(-60)}\n`);
    console.log("E2E_UPLOAD=1");

    process.stdout.write("[4/6] POST /api/smart-mastering/create\n");
    const createBody = JSON.stringify({
      title: "[e2e] Smart Mastering HTTP",
      input_object_key: uploadJson.input_object_key,
      payload: {},
      output_formats: ["wav_16_44k"],
    });
    const cr = await request("POST", "/api/smart-mastering/create", {
      headers: {
        "Content-Type": "application/json",
        "Content-Length": String(Buffer.byteLength(createBody)),
      },
      body: createBody,
      timeout: 30_000,
    });
    if (cr.status !== 200 && cr.status !== 201) {
      throw new Error(`create failed: HTTP ${cr.status}: ${cr.body.toString().slice(0, 400)}`);
    }
    let createJson;
    try { createJson = JSON.parse(cr.body.toString()); }
    catch (e) { throw new Error(`create response not JSON: ${cr.body.toString().slice(0, 200)}`); }
    const taskId = createJson.taskId;
    if (!taskId) throw new Error(`create missing taskId: ${JSON.stringify(createJson)}`);
    process.stdout.write(`      taskId=${taskId}\n`);
    console.log("E2E_CREATE=1");

    process.stdout.write("[5/6] Poll GET /api/tasks/:id until status=completed or failed\n");
    const pollDeadline = Date.now() + POLL_TIMEOUT_MS;
    let task = null;
    let attempt = 0;
    while (Date.now() < pollDeadline) {
      attempt++;
      const tr = await request("GET", `/api/tasks/${taskId}`, { timeout: 5000 });
      if (tr.status !== 200) {
        process.stderr.write(`  poll attempt ${attempt}: HTTP ${tr.status} body=${tr.body.toString().slice(0, 200)}\n`);
      } else {
        try { task = JSON.parse(tr.body.toString()); }
        catch (e) { task = null; }
        const s = task?.status;
        const p = task?.progress ?? "?";
        const cs = task?.current_step ?? "?";
        process.stdout.write(`  poll attempt ${attempt}: status=${s} progress=${p} step=${cs}\n`);
        if (s === "completed" || s === "failed") break;
      }
      await sleep(POLL_INTERVAL_MS);
    }
    if (!task) throw new Error("task polling returned null");
    if (task.status === "failed") {
      throw new Error(`task failed: error_code=${task.error_code} error_message=${task.error_message}`);
    }
    if (task.status !== "completed") {
      throw new Error(`task did not complete: status=${task.status}`);
    }
    const outputs = task.outputs || {};
    const outputUrl = outputs["wav_16_44k"] || Object.values(outputs)[0];
    if (!outputUrl || typeof outputUrl !== "string") {
      throw new Error(`task outputs missing wav_16_44k url: ${JSON.stringify(outputs)}`);
    }
    process.stdout.write(`      outputs[wav_16_44k] = ${outputUrl}\n`);

    process.stdout.write(`[6/6] GET ${outputUrl} (HTTP 200 + size >= 1000)\n`);
    if (!outputUrl.startsWith("/static/")) {
      throw new Error(`output URL must start with /static/: got ${outputUrl}`);
    }
    const dr = await request("GET", outputUrl, { timeout: 60_000 });
    const clHeader = Number(dr.headers["content-length"] ?? 0);
    const bodySize = dr.body.length;
    process.stdout.write(`      HTTP=${dr.status} Content-Length(header)=${clHeader} bodySize=${bodySize}\n`);
    if (dr.status !== 200) throw new Error(`download HTTP ${dr.status}: ${dr.body.toString().slice(0, 300)}`);
    if (bodySize < 1000) throw new Error(`download body too small: ${bodySize} bytes (< 1000)`);
    const riff = dr.body.slice(0, 4).toString("ascii");
    const wave = dr.body.slice(8, 12).toString("ascii");
    if (riff !== "RIFF" || wave !== "WAVE") {
      throw new Error(`downloaded file is not WAV: header riff=${riff} wave=${wave}`);
    }
    console.log("E2E_DOWNLOAD=1");

    process.stdout.write(
      `\n=== E2E OK === taskId=${taskId} duration_ms=${task.duration_sec ? Math.round(task.duration_sec * 1000) : "n/a"} output_bytes=${bodySize}\n`
    );
    process.exitCode = 0;
  } catch (e) {
    process.stderr.write(`\n[E2E FAILED] ${e instanceof Error ? e.message : String(e)}\n`);
    process.exitCode = 1;
  } finally {
    if (apiProc && !apiProc.killed) {
      try {
        apiProc.kill("SIGTERM");
        setTimeout(() => { if (!apiProc.killed) apiProc.kill("SIGKILL"); }, 1500).unref?.();
      } catch {}
    }
  }
}

main();
