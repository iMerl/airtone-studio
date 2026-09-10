#!/usr/bin/env node
"use strict";
const path = require("node:path");
const fs = require("node:fs");
const modPath = require.resolve("sql.js", { paths: [path.join(__dirname, "..", "apps", "api")] });
const Database = require(modPath).Database;
const taskId = process.argv[2] || "685bea8a-9fbe-4bb2-9aca-505a17c33a0a";
const candidates = [
  path.join(__dirname, "..", "workspace", "data", "airtone.db"),
  path.join(__dirname, "..", "apps", "api", "workspace", "data", "airtone.db"),
];
for (const dbPath of candidates) {
  if (!fs.existsSync(dbPath)) continue;
  console.log(`\n== DB: ${dbPath} ==`);
  const buf = fs.readFileSync(dbPath);
  const db = new Database(new Uint8Array(buf));
  try {
    const rows = db.exec(
      `SELECT id, title, module, status, inputs, reports, outputs, error_message
       FROM task WHERE id = $1`,
      { 1: taskId },
    );
    if (!rows.length || !rows[0].values.length) {
      console.log("(no match)");
      continue;
    }
    const cols = rows[0].columns;
    const values = rows[0].values[0];
    const row = {};
    cols.forEach((c, i) => (row[c] = values[i]));
    console.log("id:", row.id);
    console.log("title:", row.title);
    console.log("module:", row.module);
    console.log("status:", row.status);
    if (row.error_message) console.log("error:", row.error_message);
    try { console.log("inputs:", JSON.parse(row.inputs || "{}")); } catch {}
    let reports;
    try { reports = JSON.parse(row.reports || "{}"); } catch { reports = row.reports; }
    const lyrics = reports && reports.lyrics_result ? reports.lyrics_result : null;
    if (lyrics) {
      console.log("\n-- lyrics_result.language:", lyrics.language,
        "prob:", lyrics.language_probability, "segments:",
        Array.isArray(lyrics.segments) ? lyrics.segments.length : 0);
      console.log("full_text(len=", (lyrics.full_text || "").length, "): ",
        JSON.stringify((lyrics.full_text || "").slice(0, 220)));
      for (let i = 0; i < Math.min(5, (lyrics.segments || []).length); i++) {
        const s = lyrics.segments[i];
        console.log(`  seg[${i}] t=${s.start.toFixed(1)}-${s.end.toFixed(1)} text=`,
          JSON.stringify(s.text),
          " words #=", Array.isArray(s.words) ? s.words.length : 0);
        if (Array.isArray(s.words)) {
          const ws = s.words.slice(0, 12).map(w => JSON.stringify(w.word));
          console.log("    words(first12):", ws.join(","));
        }
      }
    } else {
      console.log("reports keys:", Object.keys(reports || {}));
    }
    try { console.log("outputs keys:", Object.keys(JSON.parse(row.outputs || "{}"))); } catch {}
  } finally {
    db.close();
  }
}
