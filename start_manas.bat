@echo off
cd /d "%~dp0"
if not exist "app\dist" (
  echo Building Manas Studio UI...
  call npm --prefix app install
  call npm run build:ui
)
if not exist "node_modules\electron" (
  echo Installing Electron desktop shell...
  call npm install
)
echo Launching Manas Desktop Studio...
call npm start
