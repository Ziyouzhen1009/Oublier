@echo off
cd /d "%~dp0"
set "PATH=C:\Program Files\nodejs;%USERPROFILE%\.cargo\bin;%PATH%"
echo [1/2] Building Oublier frontend...
call npm.cmd run build
if errorlevel 1 exit /b 1
echo [2/2] Building Oublier native executable...
cargo build --release --manifest-path "src-tauri\Cargo.toml" --offline
if errorlevel 1 exit /b 1
echo Done! Standalone binary ready at src-tauri\target\release\oublier.exe
