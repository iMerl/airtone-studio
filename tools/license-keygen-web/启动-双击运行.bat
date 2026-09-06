@echo off
REM ============================================================
REM  AirTone Studio · License Web  ·  Windows 双击启动
REM    双击即可：自动切到项目根 → 启动服务 → 打开浏览器
REM ============================================================

setlocal

cd /d "%~dp0"
cd ..\..
set PROJECT_ROOT=%CD%

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 没找到 node 命令。请先安装 Node.js LTS：https://nodejs.org/
  echo        安装完成后请关闭所有 CMD/PowerShell 窗口，重新双击本脚本。
  echo.
  pause
  exit /b 1
)

echo ==========================================
echo   AirTone Studio ^| License Web
echo   项目目录: %PROJECT_ROOT%
echo ==========================================
echo.
echo 启动中…（浏览器将自动打开 http://127.0.0.1:4004）
echo 访问口令请在下方窗口中查看。
echo 停止服务：直接关闭此窗口 或 Ctrl+C
echo.

node "tools\license-keygen-web\start.mjs"
pause
