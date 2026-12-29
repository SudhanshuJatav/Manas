@echo off
setlocal
cd /d "%~dp0"

echo ========================================================
echo   MANAS - Procedural 3D Character Studio (Source Mode)
echo ========================================================
echo.
echo TIP: If you just want to double-click an .exe without
echo installing Python or Node.js, download Manas-1.0.0-Portable.exe
echo from: https://github.com/SudhanshuJatav/Manas/releases/latest
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python 3.10+ was not found on PATH.
  echo Install Python from https://www.python.org/downloads/ (check "Add to PATH")
  echo OR download the ready-to-run .exe from GitHub Releases!
  echo.
  pause
  exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 20+ was not found on PATH.
  echo Install Node.js from https://nodejs.org/
  echo OR download the ready-to-run .exe from GitHub Releases!
  echo.
  pause
  exit /b 1
)

echo [1/4] Checking Python engine packages...
python -m pip install -r engine\requirements.txt
if errorlevel 1 (
  echo [ERROR] Failed to install Python dependencies.
  pause
  exit /b 1
)

if not exist "app\dist\index.html" (
  echo [2/4] Installing and building Studio UI...
  call npm --prefix app install
  if errorlevel 1 ( pause & exit /b 1 )
  call npm run build:ui
  if errorlevel 1 ( pause & exit /b 1 )
)

if not exist "node_modules\electron" (
  echo [3/4] Installing Electron desktop shell...
  call npm install
  if errorlevel 1 ( pause & exit /b 1 )
)

echo [4/4] Launching Manas Desktop Studio...
call npm start
if errorlevel 1 (
  echo [ERROR] Manas exited with an error.
  pause
  exit /b 1
)
