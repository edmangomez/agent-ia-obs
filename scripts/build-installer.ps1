param(
  [string]$Version = "0.1.0",
  [switch]$SkipNativeDll
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

Write-Host "==> Compilando TypeScript y verificando tests..."
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw "Error en npm.cmd run build" }
& npm.cmd test
if ($LASTEXITCODE -ne 0) { throw "Error en npm.cmd test" }

$Payload = Join-Path $Root "installer\payload"
$Runtime = Join-Path $Payload "runtime"
if (Test-Path $Payload) { Remove-Item $Payload -Recurse -Force }
New-Item -ItemType Directory -Force $Runtime | Out-Null

$NodeExe = (Get-Command node).Source
Copy-Item $NodeExe (Join-Path $Runtime "node.exe")
Copy-Item (Join-Path $Root "package.json") $Payload
Copy-Item (Join-Path $Root "start-windows.cmd") $Payload
Copy-Item (Join-Path $Root "README.md") $Payload
Copy-Item (Join-Path $Root "opencode.example.json") $Payload
Copy-Item (Join-Path $Root "antigravity-mcp.example.json") $Payload
Copy-Item (Join-Path $Root "dist") $Payload -Recurse
Copy-Item (Join-Path $Root "public") $Payload -Recurse
Copy-Item (Join-Path $Root "node_modules") $Payload -Recurse

$DllDest = Join-Path $Root "installer\agent-ia-obs.dll"
if (-not $SkipNativeDll -and -not (Test-Path $DllDest)) {
  $Cmake = Get-Command cmake -ErrorAction SilentlyContinue
  if (-not $Cmake) {
    throw "No se encontro cmake ni installer\agent-ia-obs.dll. Instala Visual Studio 2022 + CMake o ejecuta el workflow de GitHub Actions (.github/workflows/windows-release.yml) para compilar el plugin nativo."
  }

  $Template = Join-Path $env:TEMP "obs-plugintemplate-agent-ia-obs"
  if (Test-Path $Template) { Remove-Item $Template -Recurse -Force }
  git clone https://github.com/obsproject/obs-plugintemplate.git $Template
  if ($LASTEXITCODE -ne 0) { throw "No se pudo clonar obs-plugintemplate" }
  git -C $Template checkout 3e7d7ac3b5342cd7d9b88890b9c70b472d1520fc

  Copy-Item (Join-Path $Root "native\plugin.cpp") (Join-Path $Template "src\agent-ia-obs.cpp")
  $SpecPath = Join-Path $Template "buildspec.json"
  $Spec = Get-Content $SpecPath -Raw | ConvertFrom-Json
  $Spec.name = "agent-ia-obs"
  $Spec.displayName = "Agent IA OBS"
  $Spec.version = $Version
  $Spec.author = "Agent IA OBS"
  $Spec | ConvertTo-Json -Depth 20 | Set-Content $SpecPath

  $CmakePath = Join-Path $Template "CMakeLists.txt"
  $CmakeText = Get-Content $CmakePath -Raw
  $CmakeText = $CmakeText.Replace('Widgets Core)', 'Widgets Core Network REQUIRED)')
  $CmakeText = $CmakeText.Replace('Qt6::Core Qt6::Widgets)', 'Qt6::Core Qt6::Widgets Qt6::Network)')
  $CmakeText = $CmakeText.Replace('src/plugin-main.c', 'src/agent-ia-obs.cpp')
  Set-Content $CmakePath $CmakeText

  Push-Location $Template
  try {
    cmake --preset windows-x64 -DENABLE_FRONTEND_API=ON -DENABLE_QT=ON
    if ($LASTEXITCODE -ne 0) { throw "CMake configure fallo" }
    cmake --build --preset windows-x64
    if ($LASTEXITCODE -ne 0) { throw "CMake build fallo" }
  } finally {
    Pop-Location
  }

  $BuiltDll = Get-ChildItem (Join-Path $Template "build_x64") -Filter "agent-ia-obs.dll" -Recurse | Select-Object -First 1
  if (-not $BuiltDll) { throw "No se genero agent-ia-obs.dll" }
  Copy-Item $BuiltDll.FullName $DllDest
}

$Iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
if (-not (Test-Path $Iscc)) {
  throw "No se encontro Inno Setup 6 en '$Iscc'. Instalalo (winget install JRSoftware.InnoSetup) o compila en GitHub Actions."
}

Write-Host "==> Generando instalador .exe con Inno Setup..."
& $Iscc "/DAppVersion=$Version" (Join-Path $Root "installer\AgentIAOBS.iss")
if ($LASTEXITCODE -ne 0) { throw "ISCC fallo" }

Write-Host "==> Instalador listo en release\"
Get-ChildItem (Join-Path $Root "release")
