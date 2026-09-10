#!/usr/bin/env node
"use strict";
const { spawnSync } = require("node:child_process");
const isWin = process.platform === "win32";

function section(title) {
  console.log(`\n\x1b[1m\x1b[36m── ${title} ──\x1b[0m`);
}

function listNode() {
  if (isWin) {
    const out = spawnSync("powershell.exe", [
      "-NoProfile",
      "-Command",
      `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Depth 3`,
    ], { encoding: "utf8" });
    try {
      const arr = JSON.parse(out.stdout || "[]");
      return (Array.isArray(arr) ? arr : [arr]).filter(Boolean).map((p) => ({
        pid: Number(p.ProcessId), ppid: Number(p.ParentProcessId),
        cmd: String(p.CommandLine || ""),
      }));
    } catch { return []; }
  }
  const ps = spawnSync("ps", ["-Ao", "pid,ppid,command"], { encoding: "utf8" });
  const lines = (ps.stdout || "").split(/\n/).slice(1);
  const res = [];
  for (const l of lines) {
    const m = l.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    if (!/node(\.exe)?(\s|$)/.test(m[3])) continue;
    res.push({ pid: Number(m[1]), ppid: Number(m[2]), cmd: m[3] });
  }
  return res;
}

function isAirTone(p) {
  const c = p.cmd;
  return (
    c.includes("launch-api-wrapper.cjs") ||
    c.includes("start-dev.cjs") ||
    c.includes("apps/api/dist/main.js") ||
    (/vite(\.CMD|\.js)?(\s|$|\")/i.test(c) && (c.includes("4001") || c.includes("apps/web") || c.includes("apps\\\\web")))
  );
}

function tcpListening(port) {
  const net = require("node:net");
  return new Promise((r) => {
    const s = new net.Socket();
    const t = setTimeout(() => { try { s.destroy(); } catch {}; r(false); }, 500);
    s.on("error", () => { clearTimeout(t); r(false); });
    s.connect(port, "127.0.0.1", () => {
      clearTimeout(t); try { s.destroy(); } catch {}; r(true);
    });
  });
}

async function httpGet(url, timeoutMs = 3500) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { "accept": "application/json" } });
    try {
      return { ok: r.ok, status: r.status, body: await r.json() };
    } catch {
      return { ok: r.ok, status: r.status, body: await r.text() };
    }
  } catch (e) {
    return { ok: false, status: 0, body: { error: e && e.message || String(e) } };
  } finally {
    clearTimeout(t);
  }
}

function line(v) {
  return v ? `✅ 监听中` : `❌ 未监听`;
}

(async function main() {
  const procs = listNode();
  const ap = procs.filter(isAirTone);

  section("1. 进程列表（仅 AirTone 相关，其他 node 忽略）");
  if (!ap.length) {
    console.log("  （空）—— AirTone Studio 未启动，可用 pnpm dev 启动");
  } else {
    for (const p of ap) {
      const short = p.cmd.length > 180 ? p.cmd.slice(0, 180) + "..." : p.cmd;
      const role = (() => {
        if (p.cmd.includes("launch-api-wrapper")) return "API";
        if (p.cmd.includes("start-dev")) return "LAUNCHER";
        if (/vite(\.CMD|\.js)?/i.test(p.cmd)) return "WEB";
        if (p.cmd.includes("apps/api/dist/main")) return "API-RAW";
        return "?";
      })();
      console.log(`  · [\x1b[32m${role}\x1b[0m] PID=${String(p.pid).padStart(6," ")}  CMD=${short}`);
    }
  }

  section("2. 端口监听");
  const [p4000, p4001] = await Promise.all([tcpListening(4000), tcpListening(4001)]);
  console.log(`  · :4000 (API/Nest)  ${line(p4000)}`);
  console.log(`  · :4001 (Web/Vite)  ${line(p4001)}`);

  section("3. API 健康检查");
  const [ping, st, selft] = await Promise.all([
    httpGet("http://127.0.0.1:4000/api/diagnostics/ping"),
    httpGet("http://127.0.0.1:4000/api/lyrics/models/status"),
    httpGet("http://127.0.0.1:4000/api/diagnostics/selftest"),
  ]);
  console.log(`  · /api/diagnostics/ping        HTTP ${ping.status}  body=${JSON.stringify(ping.body).slice(0,120)}`);
  if (st.ok && Array.isArray(st.body)) {
    console.log(`  · /api/lyrics/models/status   HTTP ${st.status}`);
    for (const m of st.body) {
      console.log(`      - ${m.model.padEnd(9)} status=${m.status}  builtin=${!!m.is_builtin}  size=${Math.round(Number(m.size_bytes||0)/1024/1024)}MB`);
    }
  } else {
    console.log(`  · /api/lyrics/models/status   HTTP ${st.status}  ${JSON.stringify(st.body).slice(0,160)}`);
  }
  console.log(`  · /api/diagnostics/selftest   HTTP ${selft.status}  ok=${selft.body && selft.body.ok}  body=${JSON.stringify(selft.body).slice(0,220)}`);

  section("4. 常用命令速查");
  console.log(`  · 启动（推荐）：\x1b[32mpnpm dev\x1b[0m               （API :4000 + Web :4001，Ctrl-C 一起关）`);
  console.log(`  · 仅启 API：    \x1b[32mpnpm dev:api\x1b[0m`);
  console.log(`  · 仅启 Web：    \x1b[32mpnpm dev:web\x1b[0m`);
  console.log(`  · 关闭服务：    \x1b[32mpnpm stop\x1b[0m   （或 pnpm stop:all）`);
  console.log(`  · 查状态：      \x1b[32mpnpm status\x1b[0m`);
  console.log(`  · 一键自检：    \x1b[32mpnpm selftest\x1b[0m`);
  console.log(`  · 模型诊断：    \x1b[32mpnpm diagnose-models --warmup\x1b[0m`);
  console.log(`  · 打开页面：    http://localhost:4001/`);

  process.exit(0);
})();
