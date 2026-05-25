@echo off
REM Create a shortcut to auto-start.vbs in Windows Startup folder
REM This makes it run automatically when Windows boots

setlocal enabledelayedexpansion
set "startupDir=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"

REM Create shortcut using PowerShell
powershell -Command ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$shortcut = $ws.CreateShortcut('%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Booking Server.lnk'); " ^
  "$shortcut.TargetPath = 'c:\Users\User\OneDrive\Desktop\booking.com\auto-start.vbs'; " ^
  "$shortcut.WorkingDirectory = 'c:\Users\User\OneDrive\Desktop\booking.com'; " ^
  "$shortcut.WindowStyle = 7; " ^
  "$shortcut.Save()"

echo Booking.com server will now start automatically when Windows boots!
pause
