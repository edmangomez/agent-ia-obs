# Agent IA OBS 0.2.1

- **Soporte nativo para OpenCode Desktop v2.x en Windows:** detecta automaticamente `opencode-cli.exe` (eligiendo la version semver mas reciente en `%APPDATA%\ai.opencode.desktop\cli\` o `resources\opencode-cli.exe`) aunque no exista `opencode.exe` en el `PATH`.
- **Compatibilidad de flags v1 y v2:** en OpenCode v2.x ya no envia el flag eliminado `--attach` (usa el servicio en segundo plano automaticamente o `--server <url>` si se configura uno manual).
- **Ejecucion segura de shims `.cmd`/`.bat`** en Windows sin romper prompts multilinea ni JSON.
- **Ajustes actualizados:** nuevo campo opcional para ruta/binario de OpenCode tanto en el panel web como en el dialogo nativo de OBS (`Herramientas -> Agent IA OBS: conexion`).
