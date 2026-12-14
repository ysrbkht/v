@echo off
setlocal
title Lughat Bot - Update
cd /d "%~dp0"

echo.
echo ============================================================
echo    Updating the bot
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [X] Node.js was not found. Install it from https://nodejs.org
  pause
  exit /b 1
)

echo [1/3] Deploying code ...
call npx tgcloud push
if errorlevel 1 (
  echo [X] Deploy failed.
  pause
  exit /b 1
)
echo.

echo [2/3] Updating the database ...
call npx tgcloud migrate --yes
echo.

echo [3/3] Syncing the webhook ...
call npx tgcloud webhook sync
echo.

echo ============================================================
echo    Updated
echo ============================================================
echo.
pause
