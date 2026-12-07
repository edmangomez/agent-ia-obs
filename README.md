# Agent IA OBS (Antigravity + OpenCode)

Plugin nativo e interfaz de control en lenguaje natural para **OBS Studio**, disenado para conectar OBS con **Antigravity**, **OpenCode** y modelos compatibles con OpenAI/Ollama mediante **MCP (Model Context Protocol)** y un panel acoplable dentro de OBS.

## Que incluye

- **Plugin nativo de OBS (`native/plugin.cpp` -> `agent-ia-obs.dll`)**:
  - Se registra en **Paneles -> Agent IA OBS** y **Herramientas -> Agent IA OBS: conexion**.
  - Arranca automaticamente el backend local en segundo plano al abrir OBS.
- **Servidor MCP nativo (`dist/src/mcp/server.js`)**: expone 7 herramientas para Antigravity y OpenCode:
  - `obs_get_inventory`: lee escenas, fuentes, transformaciones, volumen/silencio y Modo Estudio.
  - `obs_capture_preview`: devuelve captura PNG de Previo (o Programa) para inspeccion visual.
  - `obs_validate_plan`: valida acciones sin aplicarlas.
  - `obs_execute_actions`: crea escenas, fuentes de texto/color/navegador, ajusta posiciones/escala, audio, video y salidas.
  - `obs_upsert_graphic` y `obs_restore_graphic`: motor de grafismos animados HTML/CSS/JS versionados para *Browser Source*.
  - `obs_list_graphics`: lista grafismos guardados localmente.
- **Guardrails de directo**: protege la escena en *Programa* cuando el Modo Estudio esta activo y bloquea cambios de resolucion/FPS si hay emision o grabacion activa.
- **Panel web acoplable (`http://127.0.0.1:47832/`)**: con selector de proveedor (**OpenCode**, **Antigravity** o **OpenAI-Compatible / Ollama**), flujo de **Proponer -> Revisar -> Aplicar** y visor de captura de Previo.

---

## Como generar el instalador `.exe` para Windows

El proyecto incluye el instalador propio de Inno Setup en [`installer/AgentIAOBS.iss`](installer/AgentIAOBS.iss) y el plugin nativo en [`native/plugin.cpp`](native/plugin.cpp).

### Opcion A: Automatico en GitHub Actions (recomendado)

1. Sube este repositorio a GitHub.
2. Ejecuta el workflow **Windows Installer (Agent IA OBS)** (`.github/workflows/windows-release.yml`) desde la pestana **Actions** (o crea un tag `v0.1.0`).
3. Descarga el artefacto `Agent-IA-OBS-0.1.0-Windows-x64-Setup.exe` con `agent-ia-obs.dll` y Node.js embebidos.

### Opcion B: Localmente en Windows

Requiere **Visual Studio 2022 (C++)**, **CMake** e **Inno Setup 6**:

```powershell
.\scripts\build-installer.ps1 -Version "0.1.0"
```

El instalador quedara en `release\Agent-IA-OBS-0.1.0-Windows-x64-Setup.exe` e instalara:
- La aplicacion y servidor MCP en `C:\Program Files\Agent IA OBS\`
- El plugin nativo en `C:\ProgramData\obs-studio\plugins\agent-ia-obs\bin\64bit\agent-ia-obs.dll`

---

## Arranque manual sin instalador (Panel de navegador en OBS)

```powershell
npm.cmd install
npm.cmd run build
npm.cmd test
npm.cmd start
```

1. En OBS Studio, activa **Herramientas -> Ajustes del servidor WebSocket** (puerto `4455`).
2. Ejecuta `start-windows.cmd` (o `npm.cmd start`).
3. En **Paneles -> Paneles de navegador personalizados**, anade **Agent IA OBS** con la URL `http://127.0.0.1:47832/`.
4. Abre **Ajustes** dentro del panel para guardar tu contrasena de WebSocket.

---

## Conectar con Antigravity y OpenCode (MCP)

- **Antigravity:** usa [`antigravity-mcp.example.json`](antigravity-mcp.example.json) (o copia el bloque JSON desde **Ajustes -> Servidor MCP local**).
- **OpenCode:** usa [`opencode.example.json`](opencode.example.json) como referencia en tu configuracion de OpenCode.
- **Desde el panel hacia OpenCode:** selecciona **OpenCode** en el selector de Agente (ejecuta `opencode run --format json` localmente, o usa `--attach` si ya levantaste `opencode serve`).
