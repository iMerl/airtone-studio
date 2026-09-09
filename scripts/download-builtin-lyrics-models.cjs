#!/usr/bin/env node
/**
 * download-builtin-lyrics-models.cjs
 * 下载 Xenova Whisper tiny + base 到 data/models/built-in/Xenova--whisper-{tiny,base}
 * - 仅下载 5 个核心文件（HF_REQUIRED_MIN）：config.json / tokenizer.json / preprocessor_config.json
 *   + onnx/encoder_model_quantized.onnx + onnx/decoder_model_merged_quantized.onnx
 * - 双源兜底：先 hf-mirror.com，失败（4xx/5xx/网络超时 >= 30s）重试 2 次后切 HuggingFace 官方
 * - 断点续传：已存在文件 < 远端 Content-Length → 发 Range 续传
 * - 并发：模型串行，同一模型内 5 文件并发 2（避免同时 10 连接拉垮网络）
 * - 用法：node scripts/download-builtin-lyrics-models.cjs
 *         node scripts/download-builtin-lyrics-models.cjs --source=mirror  (强制镜像)
 *         node scripts/download-builtin-lyrics-models.cjs --source=official (强制官方)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { URL } = require('url');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const BUILTIN_DIR = path.join(PROJECT_ROOT, 'data', 'models', 'built-in');
const CONNECT_TIMEOUT_MS = 20_000;
const READ_TIMEOUT_MS = 120_000;
const MAX_RETRY_PER_SOURCE = 2;
const MAX_PARALLEL_PER_MODEL = 2;

const MODELS = [
  { id: 'tiny', repo: 'Xenova/whisper-tiny',   min_enc_bytes:  6 * 1024 * 1024, min_dec_bytes: 12 * 1024 * 1024 },
  { id: 'base', repo: 'Xenova/whisper-base',   min_enc_bytes: 10 * 1024 * 1024, min_dec_bytes: 22 * 1024 * 1024 },
];

const REQUIRED_FILES = [
  { rels: ['config.json'],                                        min_bytes: 512 },
  { rels: ['tokenizer.json'],                                     min_bytes: 256 * 1024 },
  { rels: ['tokenizer_config.json'],                              min_bytes: 128 },
  { rels: ['special_tokens_map.json'],                            min_bytes: 64 },
  { rels: ['preprocessor_config.json'],                           min_bytes: 128 },
  { rels: ['generation_config.json'],                             min_bytes: 64 },
  { rels: ['vocab.json'],                                         min_bytes: 64,  optional: true },
  { rels: [
      'onnx/encoder_model_quantized.onnx',
      'onnx/encoder_model_int8.onnx',
      'onnx/encoder_model.onnx',
    ], min_bytes: 0 },  // encoder 候选 3 个变体，按顺序尝试；命中后存第一个成功的
  { rels: [
      'onnx/decoder_model_merged_quantized.onnx',
      'onnx/decoder_model_merged_int8.onnx',
      'onnx/decoder_model_merged.onnx',
      'onnx/decoder_model.onnx',
    ], min_bytes: 0 },  // decoder 候选 4 个变体
];

const SOURCES = {
  mirror:   (repo, file) => `https://hf-mirror.com/${repo}/resolve/main/${file}`,
  official: (repo, file) => `https://huggingface.co/${repo}/resolve/main/${file}`,
};

function mkdirp(p) {
  fs.mkdirSync(p, { recursive: true });
}
function fileSize(p) {
  try { return fs.statSync(p).size; } catch { return -1; }
}

function pickSourceOrder() {
  const arg = process.argv.find(a => a.startsWith('--source='));
  if (arg) {
    const val = arg.split('=')[1];
    if (val === 'mirror') return ['mirror'];
    if (val === 'official') return ['official'];
  }
  return ['mirror', 'official'];
}

function request(urlStr, { headers = {}, timeoutMs = CONNECT_TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const lib = u.protocol === 'http:' ? http : https;
    const req = lib.get(urlStr, { headers, timeout: timeoutMs }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        // redirect
        let next = res.headers.location;
        if (!/^https?:/.test(next)) next = new URL(next, u).toString();
        res.resume();
        return resolve(request(next, { headers, timeoutMs }));
      }
      resolve(res);
    });
    req.on('timeout', () => { req.destroy(new Error(`CONNECT_TIMEOUT_${timeoutMs}ms`)); });
    req.on('error', reject);
  });
}

async function headSize(urlStr) {
  const res = await request(urlStr, { headers: { 'User-Agent': 'airtone-studio-dl/1.0' } });
  res.resume();
  if (res.statusCode !== 200) return { ok: false, code: res.statusCode, size: 0 };
  const len = Number(res.headers['content-length'] || 0);
  return { ok: true, code: res.statusCode, size: len };
}

async function download(urlStr, dstPath, { expectedMinBytes = 0, label } = {}) {
  let start = fileSize(dstPath);
  if (start < 0) start = 0;
  mkdirp(path.dirname(dstPath));
  const headers = { 'User-Agent': 'airtone-studio-dl/1.0' };
  const dstExists = start >= 0 && start > 0;

  // Fast path: HEAD first; if local size already equals remote content-length,
  // skip entirely (avoids spurious HTTP 416 when Range: bytes=N- where N==size).
  let remoteLen = 0;
  try {
    const hi = await headSize(urlStr.split('?')[0]);
    if (hi.ok) remoteLen = hi.size;
  } catch {}
  if (dstExists && remoteLen > 0 && start >= remoteLen) {
    process.stdout.write(`      [${label}] exists  ${(start/1024/1024).toFixed(2)}MB == remote, skip\n`);
    return { bytes: start };
  }
  if (start > 0) headers['Range'] = `bytes=${start}-`;

  const res = await request(urlStr, { headers, timeoutMs: READ_TIMEOUT_MS });
  if (!(res.statusCode && (res.statusCode === 200 || res.statusCode === 206 || res.statusCode === 416))) {
    res.resume();
    const bodyChunk = await new Promise((r) => {
      let s = ''; res.setEncoding('utf8'); res.on('data', c => s += c.slice(0, 500)); res.on('end', () => r(s));
    });
    throw new Error(`HTTP_${res.statusCode} ${urlStr.split('?')[0]}  body=${bodyChunk.slice(0, 300)}`);
  }
  if (res.statusCode === 416) {
    // 416 = we already have everything; confirm size >= expected and return
    const total = fileSize(dstPath);
    if (total < expectedMinBytes) throw new Error(`HTTP_416 but local too small (${total} < ${expectedMinBytes}) for ${label}`);
    process.stdout.write(`      [${label}] skip  ${(total/1024/1024).toFixed(2)}MB already complete (416)\n`);
    res.resume();
    return { bytes: total };
  }
  const cl = Number(res.headers['content-length'] || 0);
  const resumed = (res.statusCode === 206);
  const mode = resumed ? 'a' : 'w';
  if (!resumed && start > 0) {
    process.stdout.write(`      [${label}] server 不支持 Range，重新下载（丢弃 ${start} 字节）\n`);
    start = 0;
  }

  const tmpPath = dstPath + '.part_' + process.pid;
  if (!resumed && start === 0) {
    // 新文件：直接写 dst
  }
  const finalDst = dstPath;
  const writer = fs.createWriteStream(finalDst, { flags: resumed ? 'a' : 'w', mode: 0o644 });

  let lastTs = Date.now(), lastBytes = start, downloadedThisTick = 0;
  const tickInt = setInterval(() => {
    const now = Date.now();
    const elapsed = (now - lastTs) / 1000;
    if (elapsed < 1) return;
    const spd = (downloadedThisTick / 1024 / 1024) / elapsed;
    const total = fileSize(finalDst);
    const pct = cl ? (total / (start + cl)) * 100 : 0;
    process.stdout.write(
      `      [${label}] ${(total / 1024 / 1024).toFixed(1)}MB ${pct.toFixed(1)}%  ${spd.toFixed(2)}MB/s\r`
    );
    lastTs = now; downloadedThisTick = 0;
  }, 1000);

  return await new Promise((resolve, reject) => {
    res.on('data', (chunk) => {
      writer.write(chunk);
      downloadedThisTick += chunk.length;
    });
    res.on('error', (e) => { clearInterval(tickInt); writer.end(); reject(e); });
    res.on('end', () => {
      writer.end(() => {
        clearInterval(tickInt);
        const total = fileSize(finalDst);
        process.stdout.write(
          `      [${label}] done  ${(total / 1024 / 1024).toFixed(2)}MB${cl ? ` / expected ${((start + cl) / 1024 / 1024).toFixed(2)}MB` : ''}            \n`
        );
        if (total < expectedMinBytes) {
          reject(new Error(`TOO_SMALL ${total} < ${expectedMinBytes}  (${label})`));
          return;
        }
        resolve({ bytes: total });
      });
    });
  });
}

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function downloadOneFile(model, rels, srcOrder, perSrcRetry = MAX_RETRY_PER_SOURCE) {
  const primaryRel = rels[0];
  const label = `${model.id}:${primaryRel.split('/').pop() || primaryRel}`;
  const isEnc = /encoder_model(_quantized|_int8)?\.onnx$/.test(primaryRel);
  const isDec = /decoder_model(_merged)?(_quantized|_int8)?\.onnx$/.test(primaryRel);
  const staticMin = REQUIRED_FILES.find(f => (f.rels || []).includes(primaryRel))?.min_bytes || 0;
  const minBytes = isEnc ? model.min_enc_bytes : isDec ? model.min_dec_bytes : staticMin;
  // 按顺序尝试每个 rel 候选（文件名变体）× src 顺序 × retry
  for (const rel of rels) {
    for (const srcKey of srcOrder) {
      const url = SOURCES[srcKey](model.repo, rel);
      for (let attempt = 1; attempt <= perSrcRetry; attempt++) {
        try {
          const head = await headSize(url.split('?')[0]);
          if (!head.ok) throw new Error(`HEAD_HTTP_${head.code}`);
          if (head.size && head.size < minBytes) throw new Error(`HEAD_TOO_SMALL ${head.size} < ${minBytes}`);
          process.stdout.write(`    [${label}] variant=${rel} src=${srcKey} attempt=${attempt}/${perSrcRetry}  HEAD ok size=${head.size ? (head.size/1024/1024).toFixed(2)+'MB' : '?'} \n`);
          // 保存为第一个（标准）rel 路径（即使是变体），Engine 按 HF_REQUIRED_MIN 标准名查找，必须精确匹配
          const saveAs = path.join(BUILTIN_DIR, `Xenova--whisper-${model.id}`, primaryRel);
          await download(url, saveAs, { expectedMinBytes: minBytes, label });
          return { src: srcKey, ok: true, variant_used: rel };
        } catch (e) {
          process.stderr.write(`    [${label}] variant=${rel} src=${srcKey} attempt=${attempt} FAIL: ${e.message}\n`);
          if (attempt < perSrcRetry) await sleep(1500 * attempt);
        }
      }
    }
  }
  throw new Error(`ALL_SOURCES_AND_VARIANTS_FAILED  ${model.id}  candidates=[${rels.join(',')}]`);
}

async function runModel(model, srcOrder) {
  process.stdout.write(`\n==> Download model=whisper-${model.id}  (5 files, sources=${srcOrder.join('→')})\n`);
  const root = path.join(BUILTIN_DIR, `Xenova--whisper-${model.id}`);
  mkdirp(root); mkdirp(path.join(root, 'onnx'));

  const queue = REQUIRED_FILES.map((f, i) => ({ i, f }));
  const workers = [];
  const results = [];
  for (let i = 0; i < MAX_PARALLEL_PER_MODEL; i++) {
    workers.push((async () => {
      while (queue.length) {
        const { i: idx, f } = queue.shift();
        try {
          const r = await downloadOneFile(model, f.rels, srcOrder);
          results.push({ idx, file: f.rels[0], ...r });
        } catch (e) {
          if (f.optional) {
            process.stdout.write(`    [${model.id}:${f.rels[0]}] OPTIONAL, skipping: ${e.message}\n`);
            results.push({ idx, file: f.rels[0], ok: false, skipped: true, optional: true });
          } else throw e;
        }
      }
    })());
  }
  await Promise.all(workers);
  results.sort((a, b) => a.idx - b.idx);
  const totalExpected = REQUIRED_FILES.filter(f => !f.optional).length;
  const totalDone = results.filter(r => r.ok || (r.optional && r.skipped)).length;
  process.stdout.write(`    => ${model.id} done ${totalDone}/${REQUIRED_FILES.length} (non-optional ${totalDone - results.filter(r=>r.optional&&r.skipped).length}/${totalExpected})\n`);
  return results;
}

(async function main() {
  const t0 = Date.now();
  mkdirp(BUILTIN_DIR);
  const srcOrder = pickSourceOrder();
  process.stdout.write(`[start] built-in dir: ${BUILTIN_DIR}\n[start] source order: ${srcOrder.join(' → ')}\n`);

  const summary = [];
  for (const m of MODELS) {
    const r = await runModel(m, srcOrder);
    summary.push({ model: m.id, files: r });
  }

  process.stdout.write(`\n===== Summary =====\n`);
  for (const s of summary) {
    process.stdout.write(`  whisper-${s.model}: ${s.files.filter(f => f.ok).length}/${REQUIRED_FILES.length} files\n`);
    for (const f of s.files) process.stdout.write(`    - ${f.file}  src=${f.src}  ok=${f.ok}\n`);
  }
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  process.stdout.write(`\nDone in ${elapsed}s\n`);
  process.stdout.write(`Next: run  node scripts/diagnose-models.cjs  验证 exit 0\n`);
})().catch(e => {
  process.stderr.write(`\n[FATAL] ${e.stack || e.message}\n`);
  process.exitCode = 1;
});
