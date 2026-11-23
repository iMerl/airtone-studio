#!/usr/bin/env node
"use strict";
/**
 * 导出流派名录（主流派 + 子流派）为本地静态快照 apps/api/assets/genres.json。
 *
 * 后端 /api/distribution/genres 默认只读该快照（不转发上游）；本脚本通过
 * `?refresh=1` 让后端直连上游取一次全量，再写入快照文件。因此刷新需满足：
 * 本地 API 已启动，且已登录 Melosian Workplace 账号。
 *
 * 用法：
 *   node scripts/sync-genres.cjs
 *   AIRTONE_API_URL=http://127.0.0.1:4000 AIRTONE_API_KEY=xxx node scripts/sync-genres.cjs
 */
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..");
const OUT_FILE = path.join(ROOT, "apps", "api", "assets", "genres.json");
const API_BASE = (process.env.AIRTONE_API_URL || "http://127.0.0.1:4000").replace(/\/+$/, "");
const API_KEY = (process.env.AIRTONE_API_KEY || "").trim();

async function main() {
  const url = `${API_BASE}/api/distribution/genres?refresh=1`;
  const headers = { accept: "application/json" };
  if (API_KEY) headers["x-api-key"] = API_KEY;

  let res;
  try {
    res = await fetch(url, { headers });
  } catch (e) {
    console.error(`[sync-genres] 请求失败：${url}\n  ${e && e.message ? e.message : e}`);
    console.error("  请确认 API 已启动（pnpm dev / pnpm dev:api）");
    process.exit(1);
  }

  const text = await res.text();
  if (!res.ok) {
    console.error(`[sync-genres] HTTP ${res.status}：${text.slice(0, 300)}`);
    process.exit(1);
  }

  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    console.error(`[sync-genres] 响应不是 JSON：${text.slice(0, 300)}`);
    process.exit(1);
  }

  const raw = Array.isArray(payload && payload.items) ? payload.items : [];
  if (raw.length === 0) {
    console.error("[sync-genres] 名录为空，已放弃写入（避免覆盖成空文件）");
    process.exit(1);
  }

  const items = raw.map((g) => ({
    code: String(g.code ?? ""),
    name_en: g.name_en ?? null,
    name_zh: g.name_zh ?? null,
    parent_code: g.parent_code ?? null,
    depth: Number(g.depth ?? 0),
  }));

  const out = {
    generated_at: new Date().toISOString(),
    source: "workplace:/api/genres",
    count: items.length,
    items,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(out, null, 2)}\n`, "utf8");

  const genres = items.filter((g) => g.depth === 0).length;
  console.log(`[sync-genres] 已写入 ${OUT_FILE}`);
  console.log(`  共 ${items.length} 条（主流派 ${genres} · 子流派 ${items.length - genres}）`);
}

main().catch((e) => {
  console.error(`[sync-genres] 未预期错误：${e && e.stack ? e.stack : e}`);
  process.exit(1);
});
