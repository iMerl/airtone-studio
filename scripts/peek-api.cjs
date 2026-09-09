#!/usr/bin/env node
"use strict";
const http = require("node:http");
function req(m, p) {
  return new Promise((res, rej) => {
    const r = http.request({ method: m, hostname: "127.0.0.1", port: 4584, path: p, timeout: 120000 }, (resp) => {
      const chunks = [];
      resp.on("data", c => chunks.push(c));
      resp.on("end", () => res({ status: resp.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
    });
    r.on("error", rej);
    r.on("timeout", () => r.destroy(new Error("timeout")));
    r.end();
  });
}
(async () => {
  try {
    const ping = await req("GET", "/api/diagnostics/ping");
    console.log("ping HTTP", ping.status, ping.body.slice(0, 200));
    const selftest = await req("GET", "/api/diagnostics/selftest");
    console.log("selftest HTTP", selftest.status);
    const len = Math.min(8000, selftest.body.length);
    console.log("selftest body", selftest.body.slice(0, len));
    let parsed; try { parsed = JSON.parse(selftest.body); } catch {}
    if (parsed) {
      console.log("\n== parsed top keys =", Object.keys(parsed).join(", "));
      for (const k of Object.keys(parsed)) {
        const v = parsed[k];
        if (v && typeof v === "object" && !Array.isArray(v)) {
          console.log(`  [${k}] keys=${Object.keys(v).join(", ")}`);
          for (const [kk, vv] of Object.entries(v)) console.log(`    ${kk}=${JSON.stringify(vv).slice(0, 120)}`);
        } else console.log(`  [${k}]=${JSON.stringify(v).slice(0, 120)}`);
      }
    }
    const models = await req("GET", "/api/lyrics/models/status");
    console.log("\nmodels/status HTTP", models.status, "\nbody=", models.body.slice(0, 2000));
  } catch (e) { console.error("ERR", e.message); process.exit(2); }
})();
