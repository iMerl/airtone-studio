#!/bin/bash
# ============================================================
# AirTone Studio · License Web  ·  macOS 双击启动
#   双击即可：自动切到项目根 → 启动服务 → 打开浏览器
# ============================================================

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${PROJECT_ROOT}"

# 查 Node
if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 没找到 node 命令。请先安装 Node.js LTS：https://nodejs.org/"
  echo "       安装完成后请关闭所有终端窗口，重新双击本脚本。"
  echo ""
  read -rp "按回车退出…" _ignore
  exit 1
fi

echo "=========================================="
echo "  AirTone Studio · License Web"
echo "  项目目录: ${PROJECT_ROOT}"
echo "=========================================="
echo ""
echo "启动中…（浏览器将自动打开 http://127.0.0.1:4004）"
echo "访问口令请在下方终端窗口中查看。"
echo "停止服务：⌃Ctrl + C 或关闭此窗口"
echo ""
exec node "tools/license-keygen-web/start.mjs"
