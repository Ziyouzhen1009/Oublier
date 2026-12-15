@echo off
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%USERPROFILE%\.cargo\bin;%PATH%"
echo Starting Oublier (dev mode with hot reload)...
call npm.cmd run tauri dev
if errorlevel 1 pause
