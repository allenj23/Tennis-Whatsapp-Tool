@echo off
setlocal
cd /d "%~dp0"

set "NODE_EXE=%~dp0runtime\node\node.exe"
if not exist "%NODE_EXE%" (
    where node >nul 2>&1
    if errorlevel 1 (
        echo Node.js not found. Run Install.bat first.
        pause
        exit /b 1
    )
    set "NODE_EXE=node"
)

if not exist "%~dp0node_modules\" (
    echo Dependencies missing. Run Install.bat first.
    pause
    exit /b 1
)

set HOST=0.0.0.0
set PORT=3000

echo Starting WhatsApp Campaign Tool...
echo.
echo  This PC:        http://localhost:%PORT%
for /f "tokens=2 delims=:" %%A in ('ipconfig ^| findstr /C:"IPv4"') do (
    for /f "tokens=1" %%B in ("%%A") do (
        echo  Other devices:  http://%%B:%PORT%
    )
)
echo.
echo Keep this window open (minimised is fine). Press Ctrl+C to stop.
echo.

start "" "http://localhost:%PORT%"
"%NODE_EXE%" src\server.js

endlocal
