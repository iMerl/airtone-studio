const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const Module = require("node:module");
function run(cmd, args, cwd) {
  console.log("\n### RUN [", cwd || process.cwd(), "]:", cmd, args.join(" "));
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false, cwd: cwd || process.cwd() });
  if (r.status !== 0) { console.log("EXIT", r.status, "signal=", r.signal); process.exit(r.status || 99); }
}
const ROOT = path.resolve(__dirname);
const sharedDir = path.join(ROOT, "packages", "shared");
const apiDir = path.join(ROOT, "apps", "api");

// 必须在子目录内才 require.resolve 得到局部 devDep
const tsupBin = Module.createRequire(path.join(sharedDir, "package.json")).resolve("tsup/dist/cli-default.js");
run(process.execPath, [tsupBin, "src/index.ts", "--format", "cjs,esm", "--dts", "--clean", "--minify"], sharedDir);

run(process.execPath, ["scripts/_fix-shared-cjs.cjs"], ROOT);

// Verify
const c = fs.readFileSync(path.join(sharedDir, "dist", "index.cjs"), "utf8");
const imps = c.match(/\bimport\s*\{[^}]*\}\s*from\s*"[^"]*"/g) || [];
const lines = c.split(/\n/);
let hasExport = false;
for (const l of lines) {
  if (/^\s*export\s*\{/.test(l) || /\bexport\s*\{[^}]*\}\s*;\s*$/.test(l)) { hasExport = true; break; }
}
console.log("verify: ESM imports=", imps.length, "| export statements=", hasExport, "| total lines=", lines.length);
console.log("HEAD 2 lines:", lines.slice(0, 2).join(" <LINE2> "));
console.log("TAIL 2 lines:", lines.slice(-2).join(" <LINE-1> "));

try {
  for (const k of Object.keys(require.cache)) delete require.cache[k];
  const req = Module.createRequire(path.join(sharedDir, "dist", "index.cjs"));
  const m = req("./index.cjs");
  const kk = Object.keys(m).sort();
  console.log("REQUIRE OK: keys count=", kk.length);
  if (!("CREATE_LYRICS_BODY_SCHEMA" in m)) { console.log("  ❌ missing CREATE_LYRICS_BODY_SCHEMA"); process.exit(2); }
  const p = m.LYRICS_PAYLOAD_SCHEMA.parse({ model: "base", language: "auto" });
  console.log("  ✅ schema language=auto parsed ->", JSON.stringify({ model: p.model, lang: p.language }));
} catch (e) { console.error("REQUIRE FAIL:", e && e.stack || e); process.exit(3); }

// API tsc
const tscBin = Module.createRequire(path.join(apiDir, "package.json")).resolve("typescript/bin/tsc");
run(process.execPath, [tscBin, "-p", "tsconfig.build.json"], apiDir);

console.log("\n==== 🏁 BUILD CHAIN OK ====");
