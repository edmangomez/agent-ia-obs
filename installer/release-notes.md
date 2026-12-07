# Agent IA OBS 0.2.0

- **Control completo de produccion en OBS:** bitrate de video/audio (modo Sencillo), resolucion y FPS, perfiles, colecciones de escenas, transiciones y duracion, carpeta de grabacion, bufer de repeticion, monitorizacion/retardo de audio, creacion generica de fuentes (`create_input` / `set_input_settings`) y filtros (`upsert_filter`, `set_filter_enabled`, `remove_filter`).
- **Motor de Trackers en vivo (`upsert_tracker` / `update_tracker`):** metas (`goal`), contadores (`counter`), marcadores (`scoreboard`), temporizadores (`timer`) y tarjetas personalizadas actualizables en tiempo real desde OpenCode, Antigravity (MCP) o HTTP sin recargar la fuente en OBS.
- **10 herramientas MCP** disponibles para Antigravity y OpenCode.
