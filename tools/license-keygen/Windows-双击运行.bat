@echo off
REM ============================================================
REM  AirTone Studio · 双击运行 (Windows 版)
REM  选择你要执行的步骤
REM ============================================================
setlocal
chcp 65001 >nul
cd /d "%~dp0\..\.."

:MENU
cls
echo ================================================================
echo   AirTone Studio  ·  授权系统  (Windows 快捷入口)
echo ================================================================
echo.
echo   [1]  01 · 生成正式密钥对 (一生只做一次)
echo   [2]  02 · 把公钥 Hex 格式化为 TypeScript 数组
echo   [3]  03 · 签发 + verify 闭环自测
echo   [4]  日常：对某台机器码签发激活码
echo   [0]  退出
echo.
set /p choice="请选择要执行的步骤 (1/2/3/4/0)： "

if "%choice%"=="1" goto STEP1
if "%choice%"=="2" goto STEP2
if "%choice%"=="3" goto STEP3
if "%choice%"=="4" goto STEP4
if "%choice%"=="0" goto END
goto MENU

:STEP1
node "tools\license-keygen\01-generate-official-keypair.mjs"
echo.
pause
goto MENU

:STEP2
node "tools\license-keygen\02-format-public-key.mjs"
echo.
pause
goto MENU

:STEP3
node "tools\license-keygen\03-self-test-roundtrip.mjs"
echo.
pause
goto MENU

:STEP4
echo.
set /p mid="请粘贴用户发来的机器码（6段或24位都行）： "
echo.
if "%mid%"=="" (echo 没有输入机器码 & pause & goto MENU)
node "tools\license-keygen\cli.mjs" --issue "%mid%" --private-key "%USERPROFILE%\.airtone\license-keygen-private.pem"
echo.
pause
goto MENU

:END
endlocal
