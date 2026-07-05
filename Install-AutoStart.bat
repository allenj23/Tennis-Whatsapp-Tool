@echo off
setlocal

set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "TARGET=%~dp0Start.bat"
set "SHORTCUT=%STARTUP%\WhatsApp Campaign Tool.lnk"

echo Installing WhatsApp Campaign Tool to auto-start with Windows...
echo.

:: Create a .lnk shortcut in the Windows Startup folder using PowerShell
powershell -NoProfile -Command ^
  "$s = (New-Object -COM WScript.Shell).CreateShortcut('%SHORTCUT%'); ^
   $s.TargetPath = '%TARGET%'; ^
   $s.WorkingDirectory = '%~dp0'; ^
   $s.WindowStyle = 7; ^
   $s.Description = 'WhatsApp Campaign Tool'; ^
   $s.Save()"

if exist "%SHORTCUT%" (
    echo Done! The tool will now start automatically when Windows starts.
    echo.
    echo  To remove auto-start later, run: Uninstall-AutoStart.bat
) else (
    echo ERROR: Could not create the startup shortcut.
    echo Please check that PowerShell is available on this computer.
)

echo.
pause
endlocal
