#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { spawnSync } = require("node:child_process");

const PORT = Number(process.env.PORT) || 4000;
const BASE = `http://127.0.0.1:${PORT}`;
const AUDIO_NAME = "demo-song-夜曲";

function postJson(url, obj, opts = {}) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(obj);
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname, port: u.port, path: u.pathname + u.search,
      method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
    }, (res) => {
      let data = "";
      res.on("data", c => data += c);
      res.on("end", () => {
        try { resolve({ statusCode: res.statusCode, headers: res.headers, data, json: data ? JSON.parse(data) : null }); }
        catch (e) { resolve({ statusCode: res.statusCode, headers: res.headers, data, json: null }); }
      });
    });
    req.on("error", reject);
    req.write(body); req.end();
  });
}
function getRaw(url) {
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
    const boundary = "----WebKitFormBoundary" + Math.random().toString(16).slice(2);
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
        try { resolve({ statusCode: res.statusCode, headers: res.headers, data, json: data ? JSON.parse(data) : null }); }
        catch (e) { resolve({ statusCode: res.statusCode, headers: res.headers, data, json: null }); }
      });
    });
    req.on("error", reject);
    req.write(body); req.end();
  });
}

function genSineWav(durationSec = 3, sr = 16000) {
  const n = Math.floor(sr * durationSec);
  const bytesPerSample = 2;
  const dataSize = n * bytesPerSample;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * bytesPerSample, 28);
  buf.writeUInt16LE(bytesPerSample, 32);
  buf.writeUInt16LE(bytesPerSample * 8, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const v = Math.min(1, Math.max(-1,
      0.6 * Math.sin(2 * Math.PI * 220 * t) + 0.2 * Math.sin(2 * Math.PI * 330 * t) + 0.08 * Math.sin(2 * Math.PI * 440 * t)
    ));
    const sample = Math.round(v * 32767);
    buf.writeInt16LE(sample, 44 + i * bytesPerSample);
  }
  return buf;
}

(async () => {
  console.log(`=== 🧪 下载 404 + 前缀修复验证（${BASE}） ===\n`);
  console.log(`🎵 构造 fixture 音频：${AUDIO_NAME}.wav (16kHz mono 3s 正弦+谐波)`);
  const wavBuf = genSineWav(3);
  process.stdout.write("1️⃣ upload...");
  const up = await multipartUpload(`${BASE}/api/lyrics/upload`, "file", `${AUDIO_NAME}.wav`, wavBuf, "audio/wav");
  console.log(` status=${up.statusCode}  input_object_key=${up.json?.input_object_key}  size=${up.json?.size}`);
  if (up.statusCode !== 201 && up.statusCode !== 200) { console.log("UPLOAD FAIL", up.data); process.exit(1); }

  process.stdout.write("2️⃣ create base 模型任务...");
  const cr = await postJson(`${BASE}/api/lyrics/create`, {
    input_object_key: up.json.input_object_key,
    title: "我的自定义标题-不等于文件名",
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
  console.log(` status=${cr.statusCode} taskId=${taskId}`);
  if (cr.statusCode >= 400 || !taskId) { console.log("CREATE FAIL", cr.data); process.exit(2); }

  process.stdout.write("3️⃣ 等待 completed ");
  let t;
  for (let i = 0; i < 30; i++) {
    process.stdout.write(".");
    await new Promise(r => setTimeout(r, 1000));
    const detail = await getRaw(`${BASE}/api/tasks/${taskId}`).then(r => JSON.parse(r.buffer.toString("utf8") || "{}"));
    t = detail;
    if (detail?.status === "completed") break;
    if (detail?.status === "failed") { console.log("\n❌ 任务失败", JSON.stringify(detail, null, 2).slice(0, 800)); process.exit(3); }
  }
  console.log(`\n   status=${t?.status} seg=${(t?.reports?.lyrics_result?.segments?.length ?? 0)} outputs keys=${t?.outputs ? Object.keys(t.outputs).join(",") : "N/A"}`);
  if (t?.status !== "completed") { console.log("❌ 超时未完成"); process.exit(4); }

  process.stdout.write("\n4️⃣ 下载 5 格式 (HTTP /api/lyrics/tasks/:id/download/:fmt):\n");
  const fmts = ["lrc", "srt", "vtt", "json", "txt"];
  for (const fmt of fmts) {
    const r = await getRaw(`${BASE}/api/lyrics/tasks/${taskId}/download/${fmt}`);
    const disp = r.headers["content-disposition"] || "";
    const ok = r.statusCode === 200 && r.buffer.length > 0 && disp.includes(`${AUDIO_NAME}.${fmt}`);
    console.log(`   ✅ ${fmt.toUpperCase()}  status=${r.statusCode}  bytes=${r.buffer.length}  Content-Disposition=${disp}  ${ok ? "PASS" : "❌ FAIL"}`);
    if (!ok) process.exitCode = 5;
  }
  process.stdout.write("\n5️⃣ ZIP 下载 (download-zip): ");
  const z = await getRaw(`${BASE}/api/lyrics/tasks/${taskId}/download-zip`);
  const zd = z.headers["content-disposition"] || "";
  const zOk = z.statusCode === 200 && z.buffer.length > 0 && zd.includes(AUDIO_NAME);
  console.log(`status=${z.statusCode}  bytes=${z.buffer.length}  Content-Disposition=${zd}  ${zOk ? "✅ PASS" : "❌ FAIL"}`);
  if (!zOk) process.exitCode = 6;

  process.stdout.write("\n6️⃣ save-edits → restore-ai 再下载：");
  const segs = [{ id: 0, start: 0, end: 1.2, text: "用户手工改的句子 A" }, { id: 1, start: 1.2, end: 2.9, text: "用户手工改句子 B" }];
  const saveR = await postJson(`${BASE}/api/lyrics/tasks/${taskId}/save-edits`, { segments: segs });
  console.log(` save status=${saveR.statusCode}`);
  for (const fmt of fmts.slice(0, 3)) {
    const r = await getRaw(`${BASE}/api/lyrics/tasks/${taskId}/download/${fmt}`);
    const disp = r.headers["content-disposition"] || "";
    const containsEdited = r.buffer.toString("utf8").includes("用户手工改的句子 A");
    console.log(`   after save: ${fmt.toUpperCase()}  status=${r.statusCode}  nameMatch=${disp.includes(AUDIO_NAME)}  containsEdited=${containsEdited}  ${r.statusCode === 200 && disp.includes(AUDIO_NAME) ? "✅" : "❌"}`);
  }
  const restR = await postJson(`${BASE}/api/lyrics/tasks/${taskId}/restore-ai`, {});
  console.log(`   restore-ai status=${restR.statusCode}  segments=${restR.json?.segmentCount}`);

  console.log(`\n=== 全部检查：exit=${process.exitCode || 0} ===`);
  process.exit(process.exitCode || 0);
})().catch(e => { console.error("FATAL", e); process.exit(99); });
