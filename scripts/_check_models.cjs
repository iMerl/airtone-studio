#!/usr/bin/env node
"use strict";
const http = require("node:http");
function getJson(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({ method: "GET", hostname: u.hostname, port: u.port, path: u.pathname + u.search, timeout: 5000 }, (res) => {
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
  const BASE = "http://127.0.0.1:4000";
  try {
    const ping = await getJson(`${BASE}/api/diagnostics/ping`);
    console.log("ping status=", ping.statusCode, "body=", ping.data);
  } catch (e) {
    console.log("ping FAIL:", e.message);
    process.exit(0);
  }
  const models = await getJson(`${BASE}/api/lyrics/models/status`);
  console.log("models status=", models.statusCode);
  console.log(models.data);
})();
