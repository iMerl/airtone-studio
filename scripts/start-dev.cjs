#!/usr/bin/env node
"use strict";
/** AirTone Studio · 开发启动入口（同时拉起 API + Web，Ctrl-C 一起退出）
 *  为什么不用 turbo run dev --parallel：turbo 会调用 @airtone/api 的 dev 脚本。
 *  如果之前是 nest start --watch，会没注入 AIRTONE_BUILTIN_MODELS_DIR / onnx PATH / NODE_PATH，
 *  导致：①转录模型全未就绪；②onnxruntime-node DLL找不到；③shared CJS require ESM SyntaxError。
 *  本脚本直接 spawn launch-api-wrapper.cjs + vite，保证 API 端 env 就位。
 */
const path = require("node:path");
const { spawn } = require("node:child_process");

const CWD = path.resolve(__dirname, "..");
const isWin = process.platform === "win32";
const viteBin = path.join(CWD, "apps", "web", "node_modules", ".bin", isWin ? "vite.CMD" : "vite");

function buildSpawn(taskName, binPath, args) {
  // Windows：.CMD/.BAT 不能直接 spawn（EINVAL），必须经 cmd.exe /d /s /c
  // 其他平台：直接 spawn
  if (isWin && /\.(CMD|BAT)$/i.test(binPath)) {
    const cmdExe = process.env.ComSpec || "cmd.exe";
    const quoted = [`"${binPath}"`, ...args.map((a) => /[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)].join(" ");
    return {
      file: cmdExe,
      args: ["/d", "/s", "/c", quoted],
      opts: { windowsVerbatimArguments: true },
    };
  }
  return { file: binPath, args, opts: {} };
}

const tasks = [
  {
    name: "API",
    color: "\x1b[36m",
    cwd: CWD,
    spawn: buildSpawn("API", process.execPath, [path.join(__dirname, "launch-api-wrapper.cjs")]),
  },
  {
    name: "WEB",
    color: "\x1b[35m",
    cwd: path.join(CWD, "apps", "web"),
    spawn: buildSpawn("WEB", viteBin, ["--host", "0.0.0.0", "--port", "4001"]),
  },
];

const procs = [];

function tag(meta, chunk) {
  const prefix = `${meta.color}[${meta.name}] \x1b[0m`;
  return String(chunk)
    .split(/\r?\n/)
    .map((l) => (l.length ? `${prefix}${l}` : ""))
    .join("\n");
}

let exiting = false;
function shutdown(signal) {
  if (exiting) return;
  exiting = true;
  process.stdout.write(`\n\x1b[33m[start-dev] 收到 ${signal}，按顺序关闭 ${procs.length} 个子进程...\x1b[0m\n`);
  for (const p of procs) {
    try {
      if (isWin) {
        // 先发优雅信号，给子进程收尾/落盘机会
        p.kill("SIGINT");
      } else {
        process.kill(-p.pid, "SIGTERM");
      }
    } catch {}
  }
  // Windows 下先温和、超时后强杀兜底，避免残留进程
  setTimeout(() => {
    if (isWin) {
      for (const p of procs) {
        try {
          const { spawnSync } = require("node:child_process");
          spawnSync("taskkill", ["/F", "/T", "/PID", String(p.pid)], { stdio: "ignore" });
        } catch {}
      }
    }
    process.exit(0);
  }, 1500).unref();
}
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP", "exit"]) {
  process.on(sig, () => shutdown(sig));
}
process.on("uncaughtException", (e) => {
  process.stderr.write(`[start-dev] uncaughtException: ${e && e.stack ? e.stack : e}\n`);
  shutdown("uncaughtException");
});

for (const task of tasks) {
  const { file, args, opts: extraOpts } = task.spawn;
  const child = spawn(file, args, {
    cwd: task.cwd || CWD,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
    shell: false,
    ...extraOpts,
  });
  child.on("error", (e) => {
    process.stderr.write(`${task.color}[${task.name}] spawn error: ${e.message}\x1b[0m\n`);
  });
  child.stdout.on("data", (c) => process.stdout.write(tag(task, c)));
  child.stderr.on("data", (c) => process.stderr.write(tag(task, c)));
  child.on("exit", (code, sig) => {
    process.stdout.write(`${task.color}[${task.name}] exit code=${code} sig=${sig}\x1b[0m\n`);
    if (!exiting) {
      shutdown(`${task.name} exit(${code ?? sig})`);
    }
  });
  procs.push(child);
  process.stdout.write(`${task.color}[${task.name}] 已启动 · PID=${child.pid} · 命令: ${file} ${args.join(" ")}\x1b[0m\n`);
}

process.stdout.write(
  `\n\x1b[32m[start-dev] AirTone Studio 正在启动：
  · Web:  http://localhost:4001/
  · API:  http://127.0.0.1:4000/api/diagnostics/ping
  · 自检: http://127.0.0.1:4000/api/diagnostics/selftest
  · 状态: 另开一个终端，执行：pnpm status
  · 关闭: 此终端 Ctrl-C ，或另开终端：pnpm stop\x1b[0m\n\n`,
);
