#!/usr/bin/env node
"use strict";
const path = require("node:path");
const ts = require.resolve("typescript", { paths: [process.cwd()] });
// ts from require.resolve .../node_modules/typescript/package.json → 取目录/bin/tsc
const dir = path.dirname(ts);
const pkg = require(path.join(dir, "..", "package.json"));
const tscBin = path.resolve(dir, "..", pkg.bin && pkg.bin.tsc ? pkg.bin.tsc : "bin/tsc");
const args = process.argv.slice(2);
console.log("TSC =", tscBin, "args=", args);
require("child_process").spawn(process.execPath, [tscBin, ...args], {
  stdio: "inherit",
  cwd: process.cwd(),
});
