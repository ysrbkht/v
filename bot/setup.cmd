@echo off
setlocal
title Lughat Bot - Setup
cd /d "%~dp0"

echo.
echo ============================================================
echo    Lughat Bot  -  Arabic-Persian Flashcard Bot
echo    Setup on Telegram Serverless
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js was not found.
  echo.
  echo     Install the LTS version from https://nodejs.org
  echo     then run this file again.
  echo.
  pause
  exit /b 1
)

for /f "tokens=*" %%v in ('node -v') do set NODEVER=%%v
echo [OK] Node.js %NODEVER%
echo.

echo [1/6] Installing tgcloud CLI ...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo [X] Install failed. Check your internet connection.
  pause
  exit /b 1
)
echo.

echo [2/6] Log in to Telegram
echo.
echo     Get the CLI Access token from:
echo       @BotFather  ^>  your bot  ^>  Serverless  ^>  CLI Access
echo     It looks like:  app123456:xxxxxxxx
echo.
call npx tgcloud login
if errorlevel 1 (
  echo [X] Login failed. Check the token and try again.
  pause
  exit /b 1
)
echo.

echo [3/6] Deploying the bot code ...
call npx tgcloud push
if errorlevel 1 (
  echo [X] Deploy failed.
  pause
  exit /b 1
)
echo.

echo [4/6] Creating database tables ...
call npx tgcloud migrate --yes
if errorlevel 1 (
  echo [!] Migration finished with warnings. Continuing.
)
echo.

echo [5/6] Loading the Sada al-Hayat vocabulary into the database ...
echo       This may take one or two minutes.
echo.
call npx tgcloud run tasks/seed "{}"
echo.

echo [6/6] Syncing the webhook ...
call npx tgcloud webhook sync
echo.

echo ============================================================
echo    Done
echo ============================================================
echo.
echo    Now open your bot in Telegram and send /start
echo.
pause
