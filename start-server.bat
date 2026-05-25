@echo off
cd /d "%~dp0"
echo Starting Booking.com Server...
echo.
start "" http://127.0.0.1:3000
timeout /t 2 /nobreak
npm start
