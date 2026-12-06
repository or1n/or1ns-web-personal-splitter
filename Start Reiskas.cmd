@echo off
rem Reiskas launcher: starts the local server in this window and opens the page. Close the window to stop it.
title Reiskas server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 20 or newer from https://nodejs.org and start this file again.
  pause
  exit /b 1
)
if /i not "%~1"=="/noopen" start "" http://localhost:8773
node server.mjs
