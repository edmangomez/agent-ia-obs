@echo off
setlocal
cd /d "%~dp0"

set "NODE_EXE=node"
if exist "runtime\node.exe" (
  set "NODE_EXE=%~dp0runtime\node.exe"
)

if not exist "node_modules" (
  echo Instalando dependencias...
  call npm.cmd install
  if errorlevel 1 exit /b 1
)

if not exist "dist\src\server\index.js" (
  echo Compilando TypeScript...
  call npm.cmd run build
  if errorlevel 1 exit /b 1
)

echo Iniciando Agent IA OBS en http://127.0.0.1:47832/
"%NODE_EXE%" dist\src\server\index.js
