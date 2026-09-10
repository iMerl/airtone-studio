#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const LOG = path.resolve(__dirname, "e2e-result.log");
const SCRIPT = path.resolve(__dirname, "e2e-fix-download-one-shot.cjs");

const logFd = fs.openSync(LOG, "w");
console.log("[runner] spawning e2e, log ->", LOG);
const child = spawn(process.execPath, [SCRIPT], {
  stdio: ["ignore", logFd, logFd],
  cwd: path.resolve(__dirname, ".."),
  env: process.env,
});
child.on("exit", (code, sig) => {
  fs.closeSync(logFd);
  console.log("[runner] e2e exit code=", code, "signal=", sig);
  const tail = fs.readFileSync(LOG, "utf8").split(/\n/).slice(-60).join("\n");
  console.log("==== e2e-result.log tail ====\n" + tail);
  process.exit(code == null ? 1 : code);
});
child.on("error", (e) => {
  console.error("[runner] spawn error:", e);
  process.exit(2);
});
