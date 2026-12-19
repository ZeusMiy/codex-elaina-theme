@echo off
setlocal
where.exe node.exe >nul 2>&1
if errorlevel 1 goto :neednode
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)"
if errorlevel 1 goto :neednode
node.exe "%~dp0desktop\launch-fresh.cjs"
if errorlevel 1 (
  pause
  exit /b 1
)
exit /b 0
:neednode
echo Node.js 22 or newer is required. You can still open preview.html.
pause
exit /b 1
