@echo off
setlocal

set "SHORTCUT=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\WhatsApp Campaign Tool.lnk"

echo Removing WhatsApp Campaign Tool from auto-start...
echo.

if exist "%SHORTCUT%" (
    del "%SHORTCUT%"
    echo Done! The tool will no longer start automatically with Windows.
) else (
    echo Auto-start shortcut was not found (already removed).
)

echo.
pause
endlocal
