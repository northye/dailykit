@echo off
cd /d "%~dp0.."
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
if not exist "%CSC%" set CSC=%WINDIR%\Microsoft.NET\Framework\v4.0.30319\csc.exe
echo Building DailyKit.exe ...
"%CSC%" /nologo /target:winexe /platform:x64 /out:DailyKit.exe /win32icon:launcher\app.ico /r:System.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Core.dll launcher\DailyKit.cs
if errorlevel 1 (echo Build FAILED & pause & exit /b 1)
echo OK
pause

