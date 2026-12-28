@echo off
title Raphael Sensei
setlocal
cd /d "%~dp0"
if not exist runtime\temp mkdir runtime\temp
set "TEMP=%CD%\runtime\temp"
set "TMP=%TEMP%"
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ /out:Raphael-Sensei.exe /reference:System.Web.Extensions.dll Desktop.cs
exit /b %errorlevel%
