#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
if [ ! -d "app/dist" ]; then
  echo "Building Manas Studio UI..."
  npm --prefix app install
  npm run build:ui
fi
if [ ! -d "node_modules/electron" ]; then
  echo "Installing Electron desktop shell..."
  npm install
fi
echo "Launching Manas Desktop Studio..."
npm start
