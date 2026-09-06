#!/usr/bin/env node
/* ============================================================
 * AirTone Studio · License Web · 启动入口
 * ------------------------------------------------------------
 * 用法：
 *   # 最简启动（自动生成访问口令，自动打开浏览器）
 *     node tools/license-keygen-web/start.mjs
 *
 *   # 指定访问口令 + 限定内网网段 + 自定义端口
 *     LICENSE_WEB_ACCESS_TOKEN=MySecret123 \
 *       node tools/license-keygen-web/start.mjs \
 *         --port 4004 \
 *         --allow-subnet 192.168.1.0/24,10.0.0.0/8 \
 *         --no-open
 *
 * 启动后终端会打印：
 *   - 访问口令（如：ATSK-XXXX-XXXX-XXXX）
 *   - 部署机本机访问： http://127.0.0.1:4004
 *   - 内网其他机器访问：http://192.168.1.100:4004 等
 * ============================================================ */

import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";

import { createServer } from "./server.mjs";

/* ---------- 参数解析 ---------- */

function parseArgs(argv) {
  const args = argv.slice(2);
  const opts = { port: 4004, allowSubnets: [], noOpen: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--port") { opts.port = Number(args[++i]) || 4004; continue; }
    if (a === "--allow-subnet") {
      const raw = (args[++i] || "").trim();
      opts.allowSubnets = raw.split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
      continue;
    }
    if (a === "--no-open") { opts.noOpen = true; continue; }
    if (a === "--help" || a === "-h") {
      printHelp();
      process.exit(0);
    }
  }
  return opts;
}

function printHelp() {
  console.log(`
AirTone Studio · License Web 启动入口

  USAGE:
    node tools/license-keygen-web/start.mjs [--port 4004] [--allow-subnet CIDR[,CIDR...]] [--no-open]

  OPTIONS:
    --port <N>             监听端口，默认 4004
    --allow-subnet <CIDR>  只允许指定网段访问（逗号分隔），默认全内网可访问（但仍需访问口令）
    --no-open              启动后不自动打开浏览器

  ENV:
    LICENSE_WEB_ACCESS_TOKEN=<string>  预设访问口令；不设置则自动生成 16 位随机口令并打印
`);
}

/* ---------- 内网 IP 探测 ---------- */

function detectInternalIps() {
  const ifaces = os.networkInterfaces();
  const result = [];
  for (const name of Object.keys(ifaces)) {
    const list = ifaces[name] ?? [];
    for (const iface of list) {
      if (iface.internal) continue;
      if (iface.family !== "IPv4" && iface.family !== 4) continue;
      const ip = iface.address;
      // 私网 IPv4：10/8、172.16-31/12、192.168/16、169.254/16（link-local）、CGN 100.64/10
      if (
        ip.startsWith("10.") ||
        ip.startsWith("192.168.") ||
        ip.startsWith("169.254.") ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
        /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)
      ) {
        result.push(ip);
      }
    }
  }
  return Array.from(new Set(result));
}

/* ---------- 自动生成访问口令 ---------- */

function genAccessToken() {
  // 16 字符：A-Z+2-7（Base32 字符集），4 个一组，方便运营口传 / 抄写
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = crypto.randomBytes(16);
  let out = "";
  for (let i = 0; i < 16; i++) out += alphabet[bytes[i] & 31];
  return out;
}

function formatTokenDisplay(t) {
  if (!t || t.length < 12) return t;
  return `${t.slice(0, 4)}-${t.slice(4, 8)}-${t.slice(8, 12)}-${t.slice(12)}`;
}

/* ---------- 打开浏览器 ---------- */

function openBrowser(url) {
  const platform = os.platform();
  try {
    if (platform === "darwin") spawnSync("open", [url], { stdio: "ignore" });
    else if (platform === "win32") spawnSync("cmd", ["/c", "start", "", url], { stdio: "ignore" });
    else spawnSync("xdg-open", [url], { stdio: "ignore" });
  } catch {}
}

/* ---------- 主流程 ---------- */

function main() {
  const opts = parseArgs(process.argv);
  const accessToken = (process.env.LICENSE_WEB_ACCESS_TOKEN || "").trim() || genAccessToken();
  const autoGen = !process.env.LICENSE_WEB_ACCESS_TOKEN;
  const deployIps = detectInternalIps();
  process.env.AT_LICENSE_STARTED_AT = new Date().toISOString();

  const server = createServer({
    port: opts.port,
    accessToken,
    deployIps,
    allowSubnets: opts.allowSubnets,
  });

  server.on("error", (e) => {
    if (e.code === "EADDRINUSE") {
      console.error(`❌ 端口 ${opts.port} 已被占用，请换端口：--port <新端口>`);
      process.exit(1);
    }
    throw e;
  });

  server.listen(opts.port, "0.0.0.0", () => {
    const tokenDisplay = formatTokenDisplay(accessToken);
    const sep = "═".repeat(72);
    console.log();
    console.log(sep);
    console.log("  AirTone Studio · License Keygen Web  启动成功");
    console.log(`  部署时间: ${new Date().toLocaleString()}`);
    console.log(`  平台: ${os.platform()}  架构: ${os.arch()}  部署系统用户: ${os.userInfo?.()?.username || "N/A"}`);
    console.log(sep);
    console.log();
    console.log("  📣  监听地址：0.0.0.0:" + opts.port + "（内网可达）");
    console.log("  🔐  访问口令：" + tokenDisplay + (autoGen ? "  ⚠️ 本次启动自动生成，重启后变化（如需固定，请设置 LICENSE_WEB_ACCESS_TOKEN 环境变量）" : "  ✅ 使用环境变量预设的访问口令"));
    console.log();
    console.log("  📍  本机部署机访问：");
    console.log("       http://127.0.0.1:" + opts.port);
    console.log("       http://localhost:" + opts.port);
    if (deployIps.length > 0) {
      console.log("  🌐  内网其他运营机器访问（复制给同事打开）：");
      for (const ip of deployIps) {
        console.log("       http://" + ip + ":" + opts.port);
      }
    } else {
      console.log("  ⚠️  未能自动探测到内网 IP（可能无网卡/VM 环境），请手动用 ifconfig/ipconfig 查看本机内网 IPv4");
    }
    if (opts.allowSubnets.length > 0) {
      console.log();
      console.log("  🚧  已启用内网网段白名单：" + opts.allowSubnets.join(", ") + "（其他网段一律 403）");
    }
    console.log();
    console.log("  ⚠️  安全提醒：");
    console.log("     ① 请确认路由器 / 防火墙未把 4004 端口映射到公网；本服务仅用于可信办公内网");
    console.log("     ② 访问口令请线下发给运营同事，不要贴群公告/不要邮件明文发");
    console.log("     ③ 【密钥工具】（生成密钥对/上传 PEM/下载审计 CSV）仅限在部署机本机（127.0.0.1）访问");
    console.log("     ④ 停止服务：关闭此终端窗口 / ⌃Ctrl + C");
    console.log(sep);
    console.log();

    if (!opts.noOpen) openBrowser(`http://127.0.0.1:${opts.port}`);
  });

  const graceful = (sig) => () => {
    process.stdout.write(`\n[${sig}] 正在关闭 License Web 服务…\n`);
    try { server.close(); } catch {}
    process.exit(0);
  };
  process.on("SIGINT", graceful("SIGINT"));
  process.on("SIGTERM", graceful("SIGTERM"));
}

main();
