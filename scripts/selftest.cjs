#!/usr/bin/env node
"use strict";
/** AirTone Studio 自检：
 *  --once  只跑一次就退出（默认）
 *  不带参数  先等 API 就绪，每 2s 重试最多 30 次，就绪后再跑 selftest
 */
const fs = require("node:fs");
const path = require("node:path");

async function httpGet(url, timeoutMs = 4000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { "accept": "application/json" } });
    let body;
    try { body = await r.json(); } catch { body = await r.text(); }
    return { ok: r.ok, status: r.status, body };
  } catch (e) {
    return { ok: false, status: 0, body: { error: e && e.message || String(e) } };
  } finally { clearTimeout(t); }
}

const WAIT_MAX = 30;
const WAIT_INTERVAL_MS = 2000;

function checkBuiltinModels() {
  const CWD = path.resolve(__dirname, "..");
  const candidates = [
    path.join(CWD, "data", "models", "built-in"),
    process.env.AIRTONE_BUILTIN_MODELS_DIR,
    path.join(CWD, "workspace", "data", "models", "built-in"),
  ].filter(Boolean);
  const REQUIRED = [
    "config.json", "tokenizer.json", "tokenizer_config.json",
    "special_tokens_map.json", "preprocessor_config.json",
    "generation_config.json",
    path.join("onnx", "encoder_model_quantized.onnx"),
    path.join("onnx", "decoder_model_merged_quantized.onnx"),
  ];
  const results = {};
  for (const root of candidates) {
    for (const model of ["Xenova--whisper-tiny", "Xenova--whisper-base"]) {
      const base = path.join(root, model);
      if (!fs.existsSync(base)) continue;
      results[model] = { root, all: REQUIRED.every((f) => fs.existsSync(path.join(base, f))) };
    }
  }
  return results;
}

(async function main() {
  const wait = !process.argv.includes("--once");
  const errors = [];
  const checks = [];

  function ck(name, ok, detail) {
    checks.push({ name, ok, detail });
    if (!ok) errors.push(`${name} · ${detail}`);
    console.log(`  ${ok ? "✅" : "❌"}  ${name}  ${detail || ""}`);
  }

  console.log("\x1b[1m\x1b[36m── AirTone Studio 自检 ──\x1b[0m");

  // Stage 1: 文件层（不需要 API 启动）
  console.log("\n\x1b[1m· Stage 1 · 磁盘就绪检查\x1b[0m");
  const builtin = checkBuiltinModels();
  ck("内置 tiny 模型目录", Object.keys(builtin).some((k) => k.includes("tiny") && builtin[k].all),
    Object.keys(builtin).filter((k) => k.includes("tiny")).map((k) => `${builtin[k].root}`).join(" ") || "未找到");
  ck("内置 base 模型目录", Object.keys(builtin).some((k) => k.includes("base") && builtin[k].all),
    Object.keys(builtin).filter((k) => k.includes("base")).map((k) => `${builtin[k].root}`).join(" ") || "未找到");

  // Stage 2: API 层
  console.log("\n\x1b[1m· Stage 2 · API 健康检查（端口 4000）\x1b[0m");
  let ping = { ok: false };
  if (wait) {
    process.stdout.write("  等待 API 就绪（最多 60s）：");
    let i = 0;
    for (; i < WAIT_MAX; i++) {
      ping = await httpGet("http://127.0.0.1:4000/api/diagnostics/ping");
      if (ping.ok) break;
      process.stdout.write(".");
      await new Promise((r) => setTimeout(r, WAIT_INTERVAL_MS));
    }
    process.stdout.write("\n");
  } else {
    ping = await httpGet("http://127.0.0.1:4000/api/diagnostics/ping");
  }
  ck("API ping", ping.ok, `HTTP ${ping.status}  body=${JSON.stringify(ping.body).slice(0,80)}`);

  const models = await httpGet("http://127.0.0.1:4000/api/lyrics/models/status");
  ck("模型状态 API 响应", models.ok && Array.isArray(models.body),
    `HTTP ${models.status}  ${Array.isArray(models.body) ? `共${models.body.length}条` : JSON.stringify(models.body).slice(0,80)}`);
  if (models.ok && Array.isArray(models.body)) {
    const tiny = models.body.find((x) => x.model === "tiny");
    const base = models.body.find((x) => x.model === "base");
    ck("转录模型 tiny 就绪", !!(tiny && tiny.status === "builtin"), tiny ? `status=${tiny.status}` : "未返回");
    ck("转录模型 base 就绪", !!(base && base.status === "builtin"), base ? `status=${base.status}` : "未返回");
  }

  const self = await httpGet("http://127.0.0.1:4000/api/diagnostics/selftest");
  ck("selftest 锚点", self.ok && self.body && self.body.ok === true,
    `HTTP ${self.status}  ok=${self.body && self.body.ok}  ${JSON.stringify(self.body).slice(0,120)}`);

  // Stage 3: Web（无需启动也能测脚本文件存在）
  console.log("\n\x1b[1m· Stage 3 · 启动脚本 & 依赖\x1b[0m");
  const CWD = path.resolve(__dirname, "..");
  const expectedFiles = [
    ["启动脚本 launch-api-wrapper", path.join(__dirname, "launch-api-wrapper.cjs")],
    ["启动脚本 start-dev",       path.join(__dirname, "start-dev.cjs")],
    ["停止脚本 stop-dev",         path.join(__dirname, "stop-dev.cjs")],
    ["状态脚本 status",           path.join(__dirname, "status.cjs")],
    ["Web vite 二进制",           path.join(CWD, "apps", "web", "node_modules", ".bin", "vite.CMD")],
    ["API dist main (nest build)", path.join(CWD, "apps", "api", "dist", "main.js")],
    ["shared CJS dist",           path.join(CWD, "packages", "shared", "dist", "index.cjs")],
  ];
  for (const [n, f] of expectedFiles) ck(n, fs.existsSync(f), f);

  // 总结
  console.log("\n\x1b[1m\x1b[36m── 总结 ──\x1b[0m");
  console.log(`  PASS: ${checks.filter((c) => c.ok).length} / ${checks.length}`);
  if (errors.length) {
    console.log(`\x1b[31m  失败项：\x1b[0m`);
    for (const e of errors) console.log(`    · ${e}`);
    console.log(`\n  建议修复动作：
    · 若 API ping 失败：执行 pnpm stop 后 pnpm dev 重启
    · 若模型状态未就绪：执行 pnpm diagnose-models --warmup 详细诊断
    · 若文件缺失：执行 pnpm install && pnpm build
    · 查看实时状态：pnpm status`);
    process.exit(1);
  } else {
    console.log(`  \x1b[32m全部检查通过\x1b[0m
     · Web 访问： http://localhost:4001/
     · 转录模型 内置 tiny / base 均就绪
     · 下载前缀 / DSP_FAILED / save-edits 等 4 条 Bug 修复已就位`);
    process.exit(0);
  }
})();
