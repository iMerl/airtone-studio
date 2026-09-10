#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");

const PORT = 4000;
const BASE = `http://127.0.0.1:${PORT}`;
const WRAPPER = path.resolve(__dirname, "launch-api-wrapper.cjs");
const AUDIO_STEM = "demo-song-夜曲";

/* ========= 通用 HTTP helpers ========= */
function postJson(url, obj) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(obj);
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname + u.search,
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
    }, (res) => {
      let data = "";
      res.on("data", c => data += c);
      res.on("end", () => {
        try { resolve({ statusCode: res.statusCode, headers: res.headers, json: data ? JSON.parse(data) : null, data }); }
        catch (e) { resolve({ statusCode: res.statusCode, headers: res.headers, data, json: null }); }
      });
    });
    req.on("error", reject);
    req.write(body); req.end();
  });
}
function getBuf(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: "GET",
    }, (res) => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => resolve({ statusCode: res.statusCode, headers: res.headers, buffer: Buffer.concat(chunks) }));
    });
    req.on("error", reject); req.end();
  });
}
function multipartUpload(url, fieldName, fileName, buffer, mimeType = "application/octet-stream") {
  return new Promise((resolve, reject) => {
    const boundary = "----TestBoundary" + Math.random().toString(16).slice(2);
    const pre = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${fileName}"\r\nContent-Type: ${mimeType}\r\n\r\n`);
    const post = Buffer.from(`\r\n--${boundary}--\r\n`);
    const body = Buffer.concat([pre, buffer, post]);
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: "POST",
      headers: { "Content-Type": `multipart/form-data; boundary=${boundary}`, "Content-Length": body.length },
    }, (res) => {
      let data = "";
      res.on("data", c => data += c);
      res.on("end", () => {
        try { resolve({ statusCode: res.statusCode, headers: res.headers, json: data ? JSON.parse(data) : null, data }); }
        catch (e) { resolve({ statusCode: res.statusCode, headers: res.headers, data, json: null }); }
      });
    });
    req.on("error", reject);
    req.write(body); req.end();
  });
}

/* ========= 音频构造 ========= */
function genSineWav(durationSec = 3, sr = 16000) {
  const n = Math.floor(sr * durationSec);
  const bps = 2;
  const dataSize = n * bps;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + dataSize, 4); buf.write("WAVE", 8);
  buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * bps, 28); buf.writeUInt16LE(bps, 32); buf.writeUInt16LE(bps * 8, 34);
  buf.write("data", 36); buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const v = Math.min(1, Math.max(-1,
      0.6 * Math.sin(2 * Math.PI * 220 * t) + 0.2 * Math.sin(2 * Math.PI * 330 * t) + 0.08 * Math.sin(2 * Math.PI * 440 * t)
    ));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * bps);
  }
  return buf;
}

/* ========= 主流程 ========= */
let apiChild = null;
let code = 0;
async function waitPing(msMax = 40000) {
  const t0 = Date.now();
  while (Date.now() - t0 < msMax) {
    try {
      const r = await getBuf(`${BASE}/api/diagnostics/ping`);
      if (r.statusCode === 200 && r.buffer.toString().includes("pong")) return true;
    } catch { /* 端口还没开 */ }
    await new Promise(r => setTimeout(r, 1500));
  }
  return false;
}

(async () => {
  console.log(`
=== 🔨 修复验证：转录歌词导出 404 + 音乐文件名前缀 ===
API 脚本: ${WRAPPER}
端口: ${PORT}
测试音频: ${AUDIO_STEM}.wav (3s, 16kHz mono)
`);
  console.log("1️⃣ 启动 API 进程（带 onnxruntime/xenova 预热）...");
  const logFd = fs.openSync(path.join(__dirname, "launch-api-wrapper.log"), "w");
  apiChild = spawn("node", [WRAPPER], {
    cwd: path.resolve(__dirname, ".."),
    stdio: ["ignore", logFd, logFd],
    detached: false,
    windowsHide: true,
    env: { ...process.env, PORT: String(PORT) },
  });
  console.log(`   PID=${apiChild.pid}`);
  const apiReady = await waitPing(45000);
  if (!apiReady) {
    console.error("❌ API 未能在 45s 内就绪，退出 log 最后 60 行:");
    try {
      const log = fs.readFileSync(path.join(__dirname, "launch-api-wrapper.log"), "utf8").split("\n");
      console.error(log.slice(-60).join("\n"));
    } catch {}
    process.exit(20);
  }
  const ping = await getBuf(`${BASE}/api/diagnostics/ping`);
  console.log(`   ✅ API 就绪 status=${ping.statusCode} body=${ping.buffer.toString().slice(0, 80)}`);

  console.log("\n2️⃣ 上传 fixture 音频...");
  const wavBuf = genSineWav(3);
  const uploadR = await multipartUpload(`${BASE}/api/lyrics/upload`, "file", `${AUDIO_STEM}.wav`, wavBuf, "audio/wav");
  console.log(`   status=${uploadR.statusCode}  key=${uploadR.json?.input_object_key}  size=${uploadR.json?.size}  original_stem=${uploadR.json?.original_stem}`);
  if (uploadR.statusCode !== 201 && uploadR.statusCode !== 200) { console.error("upload FAIL", uploadR.data); process.exit(21); }
  if (!uploadR.json?.original_stem) { console.error("upload missing original_stem"); process.exit(21); }

  console.log("\n3️⃣ 创建转录任务（模型=base, 任务标题故意≠音频文件名测试前缀）...");
  const cr = await postJson(`${BASE}/api/lyrics/create`, {
    input_object_key: uploadR.json.input_object_key,
    audio_original_stem: uploadR.json.original_stem,
    title: "我的任务标题-不等于音频名！！",
    output_formats: ["lrc", "srt", "vtt", "json", "txt"],
    payload: {
      model: "base",
      language: "auto",
      timestamp_granularity: "segment",
      punctuation: true,
      vad_mode: "none",
      vad_threshold: -30,
    },
  });
  const taskId = cr.json?.taskId || cr.json?.task_id;
  console.log(`   status=${cr.statusCode} taskId=${taskId}`);
  if (cr.statusCode >= 400 || !taskId) { console.error("create FAIL", cr.data); process.exit(22); }

  process.stdout.write("4️⃣ 等待 completed: ");
  let t;
  for (let i = 0; i < 45; i++) {
    process.stdout.write(".");
    await new Promise(r => setTimeout(r, 1000));
    try {
      const d = await getBuf(`${BASE}/api/tasks/${taskId}`);
      t = JSON.parse(d.buffer.toString("utf8") || "{}");
      if (t?.status === "completed") break;
      if (t?.status === "failed") { console.log(" ❌ failed", JSON.stringify(t).slice(0, 600)); process.exit(23); }
    } catch {}
  }
  const segN = t?.reports?.lyrics_result?.segments?.length ?? 0;
  console.log(`
   status=${t?.status}  segments=${segN}  outputs_keys=${t?.outputs ? Object.keys(t.outputs).join(",") : "N/A"}`);
  if (t?.status !== "completed") { console.error("❌ 未 completed 超时"); process.exit(24); }

  console.log("\n5️⃣ 下载 5 种格式（单格式 HTTP 200 + 非空 + 文件名前缀匹配音频名，且不含上传时间戳前缀）:");
  const fmts = ["lrc", "srt", "vtt", "json", "txt"];
  for (const fmt of fmts) {
    const r = await getBuf(`${BASE}/api/lyrics/tasks/${taskId}/download/${fmt}`);
    const disp = r.headers["content-disposition"] || "";
    const expectedName = `${AUDIO_STEM}.${fmt}`;
    const expectedEncoded = encodeURIComponent(expectedName);
    const uploadPrefixPattern = /\d{12,}-[a-z0-9]{6,10}-/i;
    const hasUploadPrefix = uploadPrefixPattern.test(decodeURIComponent(disp));
    const nameMatchesExact = disp.includes(expectedEncoded) || disp.includes(expectedName);
    const matches = r.statusCode === 200 && r.buffer.length > 0 && nameMatchesExact && !hasUploadPrefix;
    console.log(`   ${fmt.toUpperCase()}  status=${r.statusCode}  bytes=${r.buffer.length.toString().padStart(6, " ")}  Disposition=${disp}
      ${matches ? "✅ PASS" : "❌ FAIL"} (预期文件名=${expectedName}, 不含上传时间戳前缀)`);
    if (!matches) code = 25;
  }

  console.log("\n6️⃣ ZIP 下载:");
  const z = await getBuf(`${BASE}/api/lyrics/tasks/${taskId}/download-zip`);
  const zd = z.headers["content-disposition"] || "";
  const zipExpected = `${AUDIO_STEM}-转录歌词.zip`;
  const zipEncoded = encodeURIComponent(zipExpected);
  const uploadPrefixPatternZip = /\d{12,}-[a-z0-9]{6,10}-/i;
  const hasUploadPrefixZip = uploadPrefixPatternZip.test(decodeURIComponent(zd));
  const zNameMatches = zd.includes(zipEncoded) || zd.includes(zipExpected);
  const zMatches = z.statusCode === 200 && z.buffer.length > 0 && zNameMatches && !hasUploadPrefixZip;
  console.log(`   ZIP status=${z.statusCode}  bytes=${z.buffer.length}  Disposition=${zd}
    ${zMatches ? "✅ PASS" : "❌ FAIL"} (预期文件名=${zipExpected}, 不含上传时间戳前缀)`);
  if (!zMatches) code = 26;

  console.log("\n7️⃣ save-edits 重写后再下载（测试用 DB outputs 重解析也能找到文件且前缀正确）:");
  const segs = [{ id: 0, start: 0, end: 1.2, text: "用户手工修句子A" }, { id: 1, start: 1.2, end: 2.9, text: "用户手工修句子B" }];
  const saveR = await postJson(`${BASE}/api/lyrics/tasks/${taskId}/save-edits`, { segments: segs });
  console.log(`   save status=${saveR.statusCode} regenerated=${saveR.json?.regenerated}`);
  for (const fmt of ["lrc", "json", "txt"]) {
    const r = await getBuf(`${BASE}/api/lyrics/tasks/${taskId}/download/${fmt}`);
    const disp = r.headers["content-disposition"] || "";
    const expectedName = `${AUDIO_STEM}.${fmt}`;
    const upRe = /\d{12,}-[a-z0-9]{6,10}-/i;
    const nameOk = (disp.includes(encodeURIComponent(expectedName)) || disp.includes(expectedName)) && !upRe.test(decodeURIComponent(disp));
    const ok = r.statusCode === 200 && r.buffer.length > 0 && nameOk;
    console.log(`   after save: ${fmt.toUpperCase().padEnd(4)} status=${r.statusCode} bytes=${r.buffer.length} nameMatch=${ok ? "✅" : "❌"} disp=${disp}`);
    if (!ok) code = 27;
  }
  const rest = await postJson(`${BASE}/api/lyrics/tasks/${taskId}/restore-ai`, {});
  console.log(`   restore-ai status=${rest.statusCode} segments=${rest.json?.segmentCount}`);

  console.log(`\n=== 全部检查  exit code=${code} ===`);
  process.exit(code);
})().catch(e => { console.error("💥 FATAL", e); process.exit(99); })
  .finally(() => { try { if (apiChild && !apiChild.killed) apiChild.kill("SIGTERM"); } catch {} try { if (apiChild && !apiChild.killed) process.kill(apiChild.pid); } catch {} });
