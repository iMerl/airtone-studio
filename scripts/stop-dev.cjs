#!/usr/bin/env node
"use strict";
/** 干净关闭 AirTone Studio 开发进程（API + Web）
 *  策略：遍历本平台所有 node 进程，只杀：
 *   1) CommandLine 命中 launch-api-wrapper.cjs
 *   2) CommandLine 命中 vite 且在 apps/web 目录（或命令行里含 --port 4001）
 *   3) CommandLine 命中 start-dev.cjs 本身（父进程退出才不会子进程遗留）
 *   4) CommandLine 命中 apps/api/dist/main.js（nest start 产物，用户偶尔手动跑）
 *   5) Apps/web 的 vite dev server 的 node 父进程（有时 vite 是 node + vite.js 的形式，包含 apps/web）
 *  不碰 turbo / nest start --watch 的 nest cli（这些会造成模型问题，杀掉反而好；如果杀得不干净下次启动端口被占用户会报告）
 */
const isWin = process.platform === "win32";

function listNodeProcessesWin() {
  const { execSync } = require("node:child_process");
  const out = execSync(
    "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Depth 3",
    { encoding: "utf8", shell: "powershell.exe" },
  );
  try {
    const arr = JSON.parse(out || "[]");
    return (Array.isArray(arr) ? arr : [arr]).filter(Boolean).map((p) => ({
      pid: Number(p.ProcessId),
      ppid: Number(p.ParentProcessId),
      cmd: String(p.CommandLine || ""),
    }));
  } catch {
    return [];
  }
}

function listNodeProcessesPosix() {
  const { execSync } = require("node:child_process");
  const lines = execSync("ps -Ao pid,ppid,command", { encoding: "utf8" }).split(/\n/).slice(1);
  const out = [];
  for (const l of lines) {
    const m = l.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/);
    if (!m) continue;
    const cmd = m[3];
    if (!/node(\.exe)?(\s|$)/.test(cmd)) continue;
    out.push({ pid: Number(m[1]), ppid: Number(m[2]), cmd });
  }
  return out;
}

const list = isWin ? listNodeProcessesWin : listNodeProcessesPosix;

function shouldKill(p) {
  const c = p.cmd;
  if (!c) return false;
  const markers = [
    "launch-api-wrapper.cjs",
    "start-dev.cjs",
    "_run_dsp_verify.cjs",
    "_run_e2e_capture.cjs",
    "apps/api/dist/main.js",
    "apps\\\\api\\\\dist\\\\main.js",
  ];
  for (const m of markers) if (c.includes(m)) return true;
  // vite dev server：必须同时满足 vite.js / vite.CMD 且 目标端口4001 或 工作目录在 apps/web 或 workspace 下
  if (/vite(\.CMD|\.js)?(\s|$|\")/i.test(c)) {
    if (c.includes("4001") || c.includes("apps/web") || c.includes("apps\\\\web")) return true;
  }
  return false;
}

function killWin(pid) {
  const { spawnSync } = require("node:child_process");
  spawnSync("taskkill", ["/F", "/T", "/PID", String(pid)], { stdio: "ignore" });
}
function killPosix(pid) {
  try { process.kill(pid, "SIGTERM"); } catch {}
  setTimeout(() => { try { process.kill(pid, "SIGKILL"); } catch {}; }, 400).unref();
}
const kill = isWin ? killWin : killPosix;

const procs = list();
const victims = procs.filter(shouldKill);

if (!victims.length) {
  console.log("[stop] 没有 AirTone Studio 开发进程（API/Web）");
  process.exit(0);
}

console.log(`[stop] 发现 ${victims.length} 个 AirTone Studio 进程，正在按 PID 树杀：`);
for (const v of victims) {
  const short = v.cmd.length > 160 ? v.cmd.slice(0, 160) + "..." : v.cmd;
  console.log(`  - PID=${String(v.pid).padStart(6, " ")}  CMD=${short}`);
  kill(v.pid);
}

// 简单验证 5 秒内端口释放
setTimeout(() => {
  const net = require("node:net");
  let pending = 2;
  const results = {};
  for (const port of [4000, 4001]) {
    const s = new net.Socket();
    const timer = setTimeout(() => {
      results[port] = "released";
      try { s.destroy(); } catch {}
      if (--pending === 0) finish(results);
    }, 800);
    s.once("error", () => {
      clearTimeout(timer);
      results[port] = "released";
      if (--pending === 0) finish(results);
    });
    s.connect(port, "127.0.0.1", () => {
      clearTimeout(timer);
      results[port] = "still_in_use";
      try { s.destroy(); } catch {}
      if (--pending === 0) finish(results);
    });
  }
  function finish(r) {
    for (const [port, st] of Object.entries(r)) {
      const ok = st === "released";
      console.log(`  · :${port} 端口 ${ok ? "✅ 已释放" : "⚠️ 仍被占用，请稍后再试或手动杀进程"}`);
    }
    process.exit(0);
  }
}, 1200).unref();
