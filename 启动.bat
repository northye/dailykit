@echo off
title 日常工坊 DailyKit
cd /d "%~dp0"
set "PY=%~dp0runtime\python\python.exe"
if exist "%PY%" goto havepy
set "PY="
where py >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if defined PY goto havepy
where python >nul 2>nul
if not errorlevel 1 set "PY=python"
if defined PY goto havepy
echo.
echo   [!] 没有找到可用的 Python 运行环境。
echo       请把 runtime 文件夹放回本目录，或安装 Python 3.9 以上版本。
echo.
pause
exit /b 1

:havepy
if exist "%~dp0bin\ffmpeg.exe" goto run
echo   首次运行：正在准备视频组件，请稍候...
%PY% "%~dp0tools\setup_runtime.py"

:run
echo   正在启动日常工坊...
%PY% "%~dp0app.py"
if errorlevel 1 pause
exit /b 0
