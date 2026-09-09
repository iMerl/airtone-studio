#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

// pnpm workspace strict deps: @xenova/transformers only in apps/api/node_modules.
// Inject apps/api/node_modules + root node_modules onto NODE_PATH so that a
// bare `require("@xenova/transformers")` from scripts/ works.
(function injectNodePath() {
  const PROJECT_ROOT = path.resolve(__dirname, "..");
  const extra = [
    path.join(PROJECT_ROOT, "apps", "api", "node_modules"),
    path.join(PROJECT_ROOT, "node_modules"),
  ];
  const np = process.env.NODE_PATH || "";
  const current = np ? np.split(path.delimiter).filter(Boolean) : [];
  const merged = [...extra.filter(Boolean), ...current];
  process.env.NODE_PATH = merged.join(path.delimiter);
  try { require("module").Module._initPaths(); } catch {}
})();

const LYRICS_MODELS = ["tiny", "base", "small", "medium", "large-v3"];
const MODEL_BUILTIN_MASK = { tiny: true, base: true, small: false, medium: false, "large-v3": false };
const MODEL_SIZE_BYTES = {
  tiny: 60 * 1024 * 1024,
  base: 110 * 1024 * 1024,
  small: 300 * 1024 * 1024,
  medium: 900 * 1024 * 1024,
  "large-v3": 1600 * 1024 * 1024,
};
const HF_REQUIRED_MIN = [
  "config.json",
  "tokenizer.json",
  "tokenizer_config.json",
  "special_tokens_map.json",
  "preprocessor_config.json",
  "generation_config.json",
  "onnx/encoder_model_quantized.onnx",
  "onnx/decoder_model_merged_quantized.onnx",
];
const HF_RECOMMENDED = [
  "vocab.json",
  "merges.txt",
  "added_tokens.json",
  "normalizer.json",
];
const HF_OPTIONAL = [
  "onnx/encoder_model_int8.onnx",
  "onnx/decoder_model_merged_int8.onnx",
  "onnx/encoder_model_fp16.onnx",
  "onnx/decoder_model_merged_fp16.onnx",
];
const MIN_SIZE_RATIO = 0.5;
const MAX_SIZE_RATIO = 3.0;
const WARMUP_TIMEOUT_MS = 60_000;

function resolveWsRoot() {
  const env = process.env.AIRTONE_WORKSPACE_ROOT?.trim();
  if (env) return path.resolve(env);
  const candidate = path.resolve(__dirname, "..");
  const pkg = path.join(candidate, "package.json");
  if (fs.existsSync(pkg)) return candidate;
  return process.cwd();
}

function dirExists(p) {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}
function fileSize(p) {
  try { return fs.statSync(p).size; } catch { return -1; }
}

function fmtBytes(n) {
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)}MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)}GB`;
}

function inspectOneDir(dirAbs, model) {
  const r = { ok: true, errors: [], warns: [], totalBytes: 0, files: {} };
  if (!dirExists(dirAbs)) {
    r.ok = false; r.errors.push(`DIR_NOT_EXIST`); return r;
  }
  for (const f of HF_REQUIRED_MIN) {
    const fp = path.join(dirAbs, f);
    const sz = fileSize(fp);
    if (sz < 0) { r.ok = false; r.errors.push(`MISSING_REQUIRED:${f}`); r.files[f] = -1; }
    else { r.totalBytes += sz; r.files[f] = sz; }
  }
  for (const f of HF_RECOMMENDED) {
    const fp = path.join(dirAbs, f);
    const sz = fileSize(fp);
    if (sz < 0) r.warns.push(`MISSING_RECOMMENDED:${f}`);
    else { r.totalBytes += sz; r.files[f] = sz; }
  }
  for (const f of HF_OPTIONAL) {
    const fp = path.join(dirAbs, f);
    const sz = fileSize(fp);
    if (sz >= 0) { r.totalBytes += sz; r.files[f] = sz; }
  }
  if (r.ok) {
    const expected = MODEL_SIZE_BYTES[model];
    const ratio = r.totalBytes / expected;
    if (ratio < MIN_SIZE_RATIO) r.errors.push(`SIZE_TOO_SMALL:${fmtBytes(r.totalBytes)}<${(MIN_SIZE_RATIO*100).toFixed(0)}%_expected_${fmtBytes(expected)}`);
    else if (ratio > MAX_SIZE_RATIO) r.warns.push(`SIZE_LARGE:${fmtBytes(r.totalBytes)}>${(MAX_SIZE_RATIO*100).toFixed(0)}%_expected_${fmtBytes(expected)}`);
  }
  r.ok = r.ok && r.errors.length === 0;
  return r;
}

const { execSync } = require("child_process");

// Ensure `linkPath` is a directory that points at (or contains the same files as) `actualDir`.
// Strategy order:
//   1. Already exists and matches → skip
//   2. Create junction (Windows: `mklink /J`, works without admin for local NTFS paths)
//   3. Symlink dir (unix: ln -s)
//   4. Fallback: cpR (slow but works everywhere)
function ensureMirrorDir(actualDir, linkPath) {
  if (fs.existsSync(linkPath)) {
    const tryFile = path.join(actualDir, "config.json");
    const via = path.join(linkPath, "config.json");
    if (fs.existsSync(tryFile) && fs.existsSync(via)) {
      const a = fs.statSync(tryFile).size;
      const b = fs.statSync(via).size;
      if (a === b) return;
    }
    try { fs.rmSync(linkPath, { recursive: true, force: true }); } catch {}
  }
  fs.mkdirSync(path.dirname(linkPath), { recursive: true });
  const isWin = process.platform === "win32";
  try {
    if (isWin) execSync(`mklink /J "${linkPath}" "${actualDir}"`, { stdio: "ignore" });
    else fs.symlinkSync(actualDir, linkPath, "dir");
    return;
  } catch {}
  // Fallback: copy
  const cp = (src, dst) => {
    fs.mkdirSync(dst, { recursive: true });
    for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, ent.name), d = path.join(dst, ent.name);
      if (ent.isDirectory()) cp(s, d);
      else fs.copyFileSync(s, d);
    }
  };
  cp(actualDir, linkPath);
}

async function tryWarmup(dirAbs, model) {
  const result = { attempted: false, ok: false, error: null, duration_ms: 0 };
  if (!process.argv.includes("--warmup")) return result;
  result.attempted = true;
  let mod;
  try { mod = require("@xenova/transformers"); } catch (e) {
    result.error = `IMPORT_FAILED:${e.message}`; return result;
  }
  const started = Date.now();
  const timer = setTimeout(() => { result.error = `TIMEOUT_${WARMUP_TIMEOUT_MS}ms`; }, WARMUP_TIMEOUT_MS);
  try {
    const env = mod.env;
    env.allowLocalModels = true;
    env.allowRemoteModels = false;
    // Xenova's lookup: given model="<name>" (no '/' separator) it searches directly
    // at `${env.localModelPath}/<name>/` — exactly what we need. Build a mirror
    // folder named `whisper-<model>-warmup` (no '/') so no slash-based path
    // splitting kicks in, and point localModelPath at its parent.
    const builtinRoot = path.resolve(dirAbs, "..");
    const mirror = path.join(builtinRoot, `whisper-${model}-warmup`);
    ensureMirrorDir(dirAbs, mirror);
    env.localModelPath = builtinRoot;
    env.cacheDir = path.join(builtinRoot, "..", "transformers-cache");
    try { env.backends.onnx.wasm.numThreads = 2; } catch {}
    try {
      if (env.backends && env.backends.onnx) {
        const onnxB = env.backends.onnx;
        try { if (typeof onnxB.wasm !== "undefined") onnxB.wasm.providers = ["cpu"]; } catch {}
        try { onnxB.ep = onnxB.ep || {}; onnxB.ep.preferred = ["cpu"]; } catch {}
      }
    } catch {}
    const localName = `whisper-${model}-warmup`;
    const pipe = await mod.pipeline("automatic-speech-recognition", localName, {
      local_files_only: true,
      cache_dir: env.cacheDir,
      progress_callback: null,
      dtype: "fp32",
      device: "cpu",
    });
    // 0.5s 16kHz mono 静音 Float32Array
    const audioSamples = new Float32Array(8000);
    const out = await pipe(audioSamples, { return_timestamps: false, sampling_rate: 16000 });
    try { await pipe.dispose?.(); } catch {}
    clearTimeout(timer);
    const text = (out && (out.text || (Array.isArray(out) && out[0]?.text))) || "";
    result.ok = true;
    result.duration_ms = Date.now() - started;
    result.transcript_len = String(text || "").length;
  } catch (e) {
    clearTimeout(timer);
    result.error = result.error || `${e.name || "Error"}:${e.message}`;
    result.duration_ms = Date.now() - started;
  }
  return result;
}

async function main() {
  const ws = resolveWsRoot();
  const modelsRoot = path.join(ws, "data", "models");
  const builtinDir = path.join(modelsRoot, "built-in");
  const downloadedDir = path.join(modelsRoot, "downloaded");
  const manualDir = path.join(modelsRoot, "manual-import");
  const cacheDir = path.join(modelsRoot, "transformers-cache");
  for (const d of [builtinDir, downloadedDir, manualDir, cacheDir]) {
    try { fs.mkdirSync(d, { recursive: true }); } catch {}
  }

  const TIR_LABELS = { builtin: "T1-built-in", downloaded: "T2-downloaded", manual: "T3-manual" };
  const allReports = {};
  let readyCount = 0;
  let okBuiltinCount = 0;

  for (const model of LYRICS_MODELS) {
    const repoName = `Xenova--whisper-${model}`;
    const altBareName = `whisper-${model}`;
    const searchDirs = {
      downloaded: path.join(downloadedDir, repoName),
      manual: path.join(manualDir, repoName),
      builtin: path.join(builtinDir, repoName),
    };
    for (const key of ["downloaded", "manual", "builtin"]) {
      const primary = searchDirs[key];
      if (dirExists(primary)) continue;
      const alt = path.join(
        key === "downloaded" ? downloadedDir : key === "manual" ? manualDir : builtinDir,
        altBareName
      );
      if (dirExists(alt)) searchDirs[key] = alt;
    }
    const tiers = [];
    let overall = { found: false, status: "not_ready", okDir: null, warmup: null };
    for (const tier of ["downloaded", "manual", "builtin"]) {
      const dir = searchDirs[tier];
      const insp = inspectOneDir(dir, model);
      const warm = (tier !== "builtin" ? null : null);
      tiers.push({ tier: TIR_LABELS[tier], dir, ...insp, warmup: null });
      if (insp.ok && !overall.found) {
        overall.found = true; overall.status = tier === "builtin" ? "builtin" : (tier === "downloaded" ? "downloaded" : "manual");
        overall.okDir = dir;
      }
    }
    if (MODEL_BUILTIN_MASK[model]) {
      const bt = tiers.find(t => t.tier === TIR_LABELS.builtin);
      if (bt && bt.ok) okBuiltinCount++;
    }
    if (overall.found) {
      overall.warmup = await tryWarmup(overall.okDir, model);
      readyCount++;
    }
    allReports[model] = {
      is_builtin: MODEL_BUILTIN_MASK[model],
      expected_bytes: MODEL_SIZE_BYTES[model],
      tiers,
      overall,
    };
  }

  const builtinExpected = Object.values(MODEL_BUILTIN_MASK).filter(Boolean).length;
  const warmupEnabled = process.argv.includes("--warmup");
  const warmupOk = warmupEnabled
    ? Object.values(allReports).every(r => !r.overall.warmup || !r.overall.warmup.attempted || r.overall.warmup.ok === true)
    : true;
  const exit = (readyCount > 0 && okBuiltinCount === builtinExpected && warmupOk) ? 0 : 2;

  const summary = {
    workspace_root: ws,
    models_root: modelsRoot,
    generated_at: new Date().toISOString(),
    total_models: LYRICS_MODELS.length,
    ready_count: readyCount,
    builtin_ready: okBuiltinCount,
    builtin_expected: builtinExpected,
    warmup_enabled: process.argv.includes("--warmup"),
    exit_code_reason: exit === 0 ? "ALL_PASS" : (okBuiltinCount < builtinExpected ? "BUILTIN_MISSING" : "NO_MODEL_READY_OR_WARMUP_FAILED"),
    models: allReports,
  };

  const lines = [];
  lines.push(`=== diagnose-models @ ${summary.generated_at} ===`);
  lines.push(`workspace: ${summary.workspace_root}`);
  lines.push(`models_root: ${summary.models_root}`);
  lines.push(`ready: ${readyCount}/${LYRICS_MODELS.length}  builtin: ${okBuiltinCount}/${builtinExpected}  warmup:${summary.warmup_enabled ? "ON" : "OFF (use --warmup)"}`);
  lines.push("");
  for (const m of LYRICS_MODELS) {
    const r = allReports[m];
    lines.push(`[${m}] builtin=${r.is_builtin}  expected=${fmtBytes(r.expected_bytes)}  -> ${r.overall.status.toUpperCase()}`);
    for (const t of r.tiers) {
      const mark = t.ok ? "  OK " : (t.errors.length > 0 ? "  FAIL" : "  WARN");
      lines.push(`    ${mark} ${t.tier.padEnd(14)} ${t.dir}`);
      if (t.ok) lines.push(`         total=${fmtBytes(t.totalBytes)} files=${Object.entries(t.files).map(([k,v])=>`${k}=${fmtBytes(v)}`).join(" ")}`);
      else {
        for (const e of t.errors) lines.push(`         ERR  ${e}`);
        for (const w of t.warns)  lines.push(`         WARN ${w}`);
      }
    }
    if (r.overall.warmup && r.overall.warmup.attempted) {
      const w = r.overall.warmup;
      lines.push(`    warmup: ${w.ok ? "OK" : "FAIL"}  ${w.duration_ms}ms${w.error ? `  ${w.error}` : ""}`);
    } else if (r.overall.status === "builtin" || r.overall.status === "downloaded" || r.overall.status === "manual") {
      lines.push(`    warmup: OFF (add --warmup  to actually load pipeline & transcribe 0.5s silence)`);
    }
    lines.push("");
  }
  lines.push(`=> exit ${exit}  (${summary.exit_code_reason})`);
  process.stdout.write(lines.join("\n") + "\n");

  if (process.argv.includes("--json")) {
    process.stdout.write("\n---JSON---\n" + JSON.stringify(summary, null, 2) + "\n");
  }
  process.exit(exit);
}

main().catch(e => { console.error("FATAL:", e); process.exit(99); });
