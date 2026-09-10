#!/usr/bin/env node
"use strict";
const http = require("node:http");
function getJson(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ method: "GET", hostname: u.hostname, port: u.port, path: u.pathname + u.search, timeout: 8000 }, (res) => {
      let data = "";
      res.on("data", (c) => data += c.toString());
      res.on("end", () => resolve({ statusCode: res.statusCode, headers: res.headers, data }));
    });
    req.on("timeout", () => { req.destroy(new Error("timeout")); });
    req.on("error", reject);
    req.end();
  });
}
(async () => {
  for (const port of [4002, 4001]) {
    try {
      const BASE = `http://127.0.0.1:${port}`;
      const models = await getJson(`${BASE}/api/lyrics/models/status`);
      if (models.statusCode !== 200) { console.log(`:${port} models status=${models.statusCode} ${models.data.slice(0,80)}`); continue; }
      const arr = JSON.parse(models.data);
      console.log(`:${port} vite代理OK，模型列表：`);
      for (const m of arr) {
        console.log(`  - ${m.model}\tstatus=${m.status}\tis_builtin=${m.is_builtin}`);
      }
      process.exit(0);
    } catch (e) {
      console.log(`:${port} FAIL: ${e.message}`);
    }
  }
  process.exit(1);
})();
