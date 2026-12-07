# Agent IA OBS 0.1.1

- Nuevo soporte para gestionar **filtros de audio y video** en OBS Studio (`upsert_filter`, `set_filter_enabled`, `remove_filter`): ahora puedes pedir por chat agregar supresion de ruido, puerta antirruido, compresor, ganancia, limitador o chroma key directamente a cualquier entrada o fuente.
- El inventario de OBS ahora incluye los tipos de filtros disponibles (`filterKinds`) y los filtros activos de cada entrada.
- Incluye plugin nativo para OBS (`agent-ia-obs.dll`), servidor MCP (`dist/src/mcp/server.js`) y panel acoplable.
