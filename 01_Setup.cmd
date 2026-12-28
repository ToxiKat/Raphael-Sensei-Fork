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
echo Raphael Sensei   ^|   One time download for Windows x64
echo.
echo   1   Both modes    about 14.7 GB of models   [recommended]
echo   2   Quality only  about 13.3 GB of models
echo   3   Fast only     about 2.22 GB of models
echo.
echo Allow another 3 GB for runtime files and setup.
choice /C 123 /N /M "Choose 1, 2 or 3: "
set "PICK=%ERRORLEVEL%"
set "MODE=both"
if "%PICK%"=="2" set "MODE=quality"
if "%PICK%"=="3" set "MODE=fast"
if "%PICK%"=="255" goto failed
set "NVER=v24.24.0"
set "RT=%CD%\runtime\node-%NVER%-win-x64"
set "PATH=%RT%;%PATH%"
if exist "%RT%\node.exe" goto modules
if not exist "runtime" mkdir "runtime"
echo Fetching the portable Node.js runtime from nodejs.org
curl.exe -q -fL --retry 4 --proto "=https" --proto-redir "=https" -o "runtime\node.zip" "https://nodejs.org/dist/%NVER%/node-%NVER%-win-x64.zip"
if errorlevel 1 goto failed
powershell.exe -NoProfile -NonInteractive -Command "if ((Get-FileHash -LiteralPath 'runtime\node.zip' -Algorithm SHA256).Hash -ne '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc') {exit 1}"
if errorlevel 1 goto failed
tar.exe -xf "runtime\node.zip" -C "runtime"
if errorlevel 1 goto failed
del "runtime\node.zip"
:modules
echo Installing the packages listed in package-lock.json
"%RT%\node.exe" "%RT%\node_modules\npm\bin\npm-cli.js" ci --ignore-scripts --include=optional --no-fund --no-audit --no-update-notifier
if errorlevel 1 goto failed
"%RT%\node.exe" setup.mjs %MODE%
if errorlevel 1 goto failed
if not "%MODE%"=="fast" "%RT%\node.exe" review-setup.mjs
if errorlevel 1 goto failed
call Build.cmd
if errorlevel 1 (
  echo Desktop build failed. Check .NET Framework 4.8 and run Build.cmd again.
  echo You can still open 02_Library.cmd.
  pause
  exit /b 1
)
echo Setup complete. Open Raphael-Sensei.exe.
pause
exit /b 0
:failed
echo Setup stopped. Check the message above. Fix it and rerun setup.
echo Use a short local folder such as C:\Raphael-Sensei with enough free space.
pause
exit /b 1

