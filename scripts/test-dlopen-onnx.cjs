#!/usr/bin/env node
"use strict";
const path = require("node:path");
const Module = require("node:module");
const rootNM = path.resolve(__dirname, "..", "node_modules");
const apiNM = path.resolve(__dirname, "..", "apps", "api", "node_modules");
const ortRel = path.join(rootNM, ".pnpm", "onnxruntime-node@1.29.0", "node_modules", "onnxruntime-node", "bin", "napi-v6", "win32", "x64");
console.log("[test1] plain onnxruntime-node require");
console.log("  NODE_PATH will set:", apiNM, rootNM);
console.log("  ort DLL dir:", ortRel, "exists?", require("fs").existsSync(ortRel));
const fs = require("fs");
console.log("  ort DLL dir files:", fs.existsSync(ortRel) ? fs.readdirSync(ortRel).join(", ") : "N/A");
process.env.PATH = ortRel + ";" + (process.env.PATH || "");
process.env.NODE_PATH = [apiNM, rootNM].filter(Boolean).join(";");
Module._initPaths();
console.log("  process.env.NODE_PATH =", process.env.NODE_PATH);
try {
  const ort = require("onnxruntime-node");
  console.log("  ✅ onnxruntime-node loaded. InferenceSession=", typeof ort.InferenceSession, "env keys=", Object.keys(ort).slice(0,8).join(","));
} catch (e) {
  console.log("  ❌ FAIL onnxruntime-node:", e.code, "\n", e.stack || e.message);
  process.exit(1);
}
console.log("\n[test2] @xenova/transformers require");
try {
  const { pipeline, env } = require("@xenova/transformers");
  console.log("  ✅ @xenova/transformers loaded. typeof pipeline=", typeof pipeline, "env.backends.onnx?", !!env && env.backends && !!env.backends.onnx);
} catch (e) {
  console.log("  ❌ FAIL @xenova:", e.code, "\n", e.stack || e.message);
  process.exit(2);
}
console.log("\n=> test dlopen PASS. exit 0");
