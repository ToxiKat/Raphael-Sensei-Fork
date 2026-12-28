@echo off
title Raphael Sensei
setlocal
cd /d "%~dp0"
if not exist "runtime\temp" mkdir "runtime\temp"
set "TEMP=%CD%\runtime\temp"
set "TMP=%TEMP%"
set "npm_config_cache=%CD%\runtime\npm-cache"
set "RAYON_NUM_THREADS=3"
set "OMP_NUM_THREADS=4"
chcp 65001 >nul
set "RT=%CD%\runtime\node-v24.24.0-win-x64"
set "PATH=%RT%;%PATH%"
if not exist "%RT%\node.exe" goto setup
"%RT%\node.exe" main.mjs %*
if errorlevel 1 goto failed
if "%~1"=="" pause
exit /b 0
:setup
echo Run 01_Setup.cmd first.
:failed
pause
exit /b 1
