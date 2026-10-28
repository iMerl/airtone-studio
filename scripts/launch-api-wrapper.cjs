#!/usr/bin/env node
"use strict";
const path = require("node:path");
const Module = require("node:module");
const fs = require("node:fs");

const __root = path.resolve(__dirname, "..");
const rootNM = path.join(__root, "node_modules");
const apiNM = path.join(__root, "apps", "api", "node_modules");
const isWin = process.platform === "win32";
const PATH_SEP = path.delimiter; // Windows=";"，macOS/Linux=":"

// onnxruntime 原生库目录：仅 Windows 需要注入 PATH（.dll 依赖 PATH 定位）；
// macOS 的 .dylib 由 dyld @rpath、Linux 的 .so 由 $ORIGIN rpath 自动定位，无需注入 PATH。
// 目录按 platform/arch 动态生成，版本号从 apps/api 实际 symlink 解析，避免硬编码 @1.14.0。
if (isWin) {
  const ortPkg = path.join(apiNM, "onnxruntime-node");
  let ortReal = ortPkg;
  try { ortReal = fs.realpathSync(ortPkg); } catch {}
  const ortBin = path.join(ortReal, "bin");
  if (fs.existsSync(ortBin)) {
    for (const napi of fs.readdirSync(ortBin)) {
      const archDir = path.join(ortBin, napi, process.platform, process.arch);
      if (fs.existsSync(path.join(archDir, "onnxruntime_binding.node"))) {
        const p = process.env.PATH || "";
        if (!p.toLowerCase().includes(archDir.toLowerCase())) process.env.PATH = archDir + PATH_SEP + p;
        break;
      }
    }
  }
}
process.env.NODE_PATH = [apiNM, rootNM, process.env.NODE_PATH || ""].filter(Boolean).join(PATH_SEP);
Module._initPaths();
process.env.NODE_ENV = process.env.NODE_ENV || "production";
process.env.BULLMQ_MODE = process.env.BULLMQ_MODE || "memory";
if (!process.env.PORT) process.env.PORT = "4000";
if (!process.env.AIRTONE_APP_VERSION) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__root, "package.json"), "utf8"));
    if (pkg.version) process.env.AIRTONE_APP_VERSION = String(pkg.version);
  } catch {}
}
// Fallback dirs: match main.ts original convention of {WORKSPACE}/workspace/*
const workspaceRoot = path.join(__root, "workspace");
process.env.AIRTONE_DATA_DIR = process.env.AIRTONE_DATA_DIR || path.join(workspaceRoot, "data");
process.env.AIRTONE_EXPORT_DIR = process.env.AIRTONE_EXPORT_DIR || path.join(workspaceRoot, "exports");
process.env.AIRTONE_UPLOAD_DIR = process.env.AIRTONE_UPLOAD_DIR || path.join(workspaceRoot, "uploads");
process.env.AIRTONE_PROJECT_ROOT = process.env.AIRTONE_PROJECT_ROOT || path.join(workspaceRoot, "projects");
process.env.AIRTONE_BACKUP_DIR = process.env.AIRTONE_BACKUP_DIR || path.join(workspaceRoot, "backups");
process.env.AIRTONE_BUILTIN_MODELS_DIR = process.env.AIRTONE_BUILTIN_MODELS_DIR || path.join(__root, "data", "models", "built-in");
for (const k of ["AIRTONE_DATA_DIR","AIRTONE_EXPORT_DIR","AIRTONE_UPLOAD_DIR","AIRTONE_PROJECT_ROOT","AIRTONE_BACKUP_DIR"]) fs.mkdirSync(process.env[k], { recursive: true });

const API_ENTRY = path.join(__root, "apps", "api", "dist", "main.js");
if (!fs.existsSync(API_ENTRY)) {
  process.stderr.write(`[launcher] API dist missing at ${API_ENTRY}. Please: cd apps/api && pnpm build\n`);
  process.exit(2);
}
process.stdout.write(`[launcher] PATH=${process.env.PATH.split(PATH_SEP)[0]}…\n`);
process.stdout.write(`[launcher] NODE_PATH=${process.env.NODE_PATH.split(PATH_SEP).slice(0,2).join(PATH_SEP)}…\n`);
process.stdout.write(`[launcher] PORT=${process.env.PORT} entry=${API_ENTRY}\n`);

let warmupOk = false;
try {
  const ortWarm = require("onnxruntime-node");
  process.stdout.write(`[launcher] warmup onnxruntime-node ✅ typeof InferenceSession=${typeof ortWarm.InferenceSession}\n`);
  const xenWarm = require("@xenova/transformers");
  process.stdout.write(`[launcher] warmup @xenova/transformers ✅ typeof pipeline=${typeof xenWarm.pipeline} env.backends.onnx?=${!!(xenWarm.env && xenWarm.env.backends && xenWarm.env.backends.onnx)}\n`);
  warmupOk = true;
} catch (e) {
  process.stdout.write(`[launcher] ⚠ warmup dl failed first pass: ${e && e.code ? e.code : ""} ${e && e.message ? e.message : ""}\n`);
  try { Module._initPaths(); } catch {}
  try {
    const ortWarm2 = require("onnxruntime-node");
    process.stdout.write(`[launcher] warmup2 onnxruntime-node ✅ typeof InferenceSession=${typeof ortWarm2.InferenceSession}\n`);
    const xenWarm2 = require("@xenova/transformers");
    process.stdout.write(`[launcher] warmup2 @xenova ✅ typeof pipeline=${typeof xenWarm2.pipeline}\n`);
    warmupOk = true;
  } catch (e2) {
    process.stderr.write(`[launcher] ❌ warmup both failed: ${e2 && e2.stack ? e2.stack : String(e2)}\n`);
    process.exit(3);
  }
}
if (warmupOk) {
  Module._initPaths();
  process.stdout.write(`[launcher] starting Nest via ${API_ENTRY}...\n`);
  try { require(API_ENTRY); }
  catch (boot) {
    process.stderr.write(`[launcher] ❌ boot exception: ${boot && boot.stack ? boot.stack : String(boot)}\n`);
    process.exit(4);
  }
}
