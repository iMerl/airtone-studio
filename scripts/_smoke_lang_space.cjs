#!/usr/bin/env node
"use strict";
/** 手工 smoke：验证 joinWords / joinSegments 的语言策略是否正确 */
const path = require("node:path");
const appRoot = path.resolve(__dirname, "..");
process.env.NODE_PATH = [
  path.join(appRoot, "apps", "api", "dist"),
  path.join(appRoot, "packages", "shared", "dist"),
  path.join(appRoot, "node_modules"),
  path.join(appRoot, "apps", "api", "node_modules"),
].filter(Boolean).join(";");
require("module").Module._initPaths();

// Build JS not yet done, use ts-node-less-compile via sucrase? 直接用 TypeScript API 转译单文件避免 ts-node 依赖
const ts = require("typescript");
const fs = require("fs");
const src = fs.readFileSync(path.join(appRoot, "apps", "api", "src", "modules", "lyrics", "engines", "post-processor.ts"), "utf8");
const out = ts.transpileModule(src, {
  compilerOptions: {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    esModuleInterop: true,
    experimentalDecorators: true,
    emitDecoratorMetadata: true,
    skipLibCheck: true,
  },
});
const { writeFileSync, mkdirSync } = require("fs");
const tmp = path.join(appRoot, "workspace", "_tmp_postproc_build");
mkdirSync(tmp, { recursive: true });
const jsFile = path.join(tmp, "post-processor.js");
writeFileSync(jsFile, out.outputText);
const { normalizeLyricsResult } = require(jsFile);

function print(label, got, expect) {
  const ok = expect === undefined ? true : got === expect;
  console.log(`${ok ? "✅" : "❌"}  ${label}`);
  console.log("    got:", JSON.stringify(got).slice(0, 400));
  if (expect !== undefined && !ok) console.log("    exp:", JSON.stringify(expect).slice(0, 400));
  return ok;
}
let pass = 0, fail = 0;
function ck(label, got, expect) { if (print(label, got, expect)) pass++; else fail++; }

// Case 1 英文：相邻词间必须空格
const enSeg1 = normalizeLyricsResult({
  language: "en",
  segments: [{
    start: 15.3, end: 21.67, text: "saiditwasjustablurablurIsighmywindowpain",
    words: [{word:"said",start:15.3,end:20.82,prob:.75},{word:"it",start:20.82,end:21.08,prob:.75},{word:"was",start:21.08,end:21.52,prob:.75},{word:"just",start:21.52,end:21.96,prob:.75},{word:"a",start:21.96,end:22.34,prob:.75},{word:"blur",start:22.34,end:22.68,prob:.75},{word:"a",start:18.91,end:19.31,prob:.75},{word:"blur",start:19.31,end:19.61,prob:.75},{word:"I",start:19.91,end:19.95,prob:.75},{word:"sigh",start:19.95,end:20.29,prob:.75},{word:"my",start:20.29,end:20.65,prob:.75},{word:"window",start:20.65,end:21.13,prob:.75},{word:"pain",start:21.13,end:21.67,prob:.75}],
  }],
});
ck("EN: words 间强制空格", enSeg1.segments[0].text,
  "said it was just a blur a blur I sigh my window pain");

// Case 2 ♪ 纯标点（音乐符号）两侧不加空格
const enSeg2 = normalizeLyricsResult({
  language: "en",
  segments: [{
    start: 0, end: 5, text: "♪Evenifonlysomethingliketherain♪♪Iputmyfavoriterecordon♪",
    words: [{word:"♪",start:0,end:0.4},{word:"Even",start:0.4,end:0.6},{word:"if",start:0.6,end:0.8},{word:"only",start:0.8,end:1.1},{word:"something",start:1.1,end:1.6},{word:"like",start:1.6,end:2.2},{word:"the",start:2.2,end:2.6},{word:"rain",start:2.6,end:2.9},{word:"♪",start:2.9,end:3.9},{word:"♪",start:3.9,end:4},{word:"I",start:4,end:4.02},{word:"put",start:4.02,end:4.2},{word:"my",start:4.2,end:4.5},{word:"favorite",start:4.5,end:5.0},{word:"record",start:5.0,end:5.7},{word:"on",start:5.7,end:6.1},{word:"♪",start:6.1,end:6.5}],
  }],
});
ck("EN: 标点/♪ 两侧不加空格", enSeg2.segments[0].text,
  "♪Even if only something like the rain♪♪I put my favorite record on♪");

// Case 3 CJK 中文字符间不应加空格
const zhSeg = normalizeLyricsResult({
  language: "zh",
  segments: [{
    start: 0, end: 2, text: "",
    words: [{word:"今",start:0,end:0.5},{word:"天",start:0.5,end:1},{word:"天",start:1,end:1.4},{word:"气",start:1.4,end:1.8},{word:"很",start:1.8,end:1.9},{word:"好",start:1.9,end:2}],
  }],
});
ck("ZH: CJK 字间无空格", zhSeg.segments[0].text, "今天天气很好");

// Case 4 中英混合：中文词紧排，和英文词之间也不加空格
const mixSeg = normalizeLyricsResult({
  language: "zh",
  segments: [{
    start: 0, end: 3, text: "",
    words: [{word:"今",start:0,end:.3},{word:"晚",start:.3,end:.6},{word:"听",start:.6,end:.9},{word:"Taylor",start:.9,end:1.4},{word:"Swift",start:1.4,end:1.8},{word:"的",start:1.8,end:1.9},{word:"歌",start:1.9,end:2.2}],
  }],
});
ck("ZH→EN: CJK 和英文之间也不加空格", mixSeg.segments[0].text, "今晚听TaylorSwift的歌");

// Case 5 日文假名间也不加空格
const jaSeg = normalizeLyricsResult({
  language: "ja",
  segments: [{ start:0,end:2,text:"", words:[{word:"こ",start:0,end:.3},{word:"ん",start:.3,end:.6},{word:"に",start:.6,end:.9},{word:"ち",start:.9,end:1.2},{word:"は",start:1.2,end:1.5}] }],
});
ck("JA: 假名间无空格", jaSeg.segments[0].text, "こんにちは");

// Case 6 unknown/auto 含 CJK → CJK 侧不加空格
const autoCjkSeg = normalizeLyricsResult({
  language: "auto",
  segments: [{start:0,end:2,text:"", words:[{word:"你好",start:0,end:1},{word:"Hello",start:1,end:2}]}],
});
ck("AUTO 含 CJK: CJK 侧不加空格", autoCjkSeg.segments[0].text, "你好Hello");

// Case 7 full_text: 多段也按语言策略拼
const multiSeg = normalizeLyricsResult({
  language: "en",
  segments: [
    { start:0,end:1,text:"", words:[{word:"Hello",start:0,end:.5},{word:"world",start:.5,end:1}] },
    { start:1,end:2,text:"", words:[{word:"This",start:1,end:1.3},{word:"is",start:1.3,end:1.5},{word:"great",start:1.5,end:2}] },
  ],
});
ck("EN full_text: 段间也空格", multiSeg.full_text, "Hello world This is great");

// Case 8: 老数据 words 是 undefined → 保留原 raw text
const rawTextOnly = normalizeLyricsResult({
  language: "en",
  segments: [{ start:0,end:1,text:"I said it was okay" }],
});
ck("EN no words 兜底：保持原 text", rawTextOnly.segments[0].text, "I said it was okay");

console.log("\nTOTAL:", pass, "passed,", fail, "failed");
process.exit(fail > 0 ? 1 : 0);
