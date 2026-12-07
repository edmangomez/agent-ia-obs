import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { getGraphicsDir, getTrackersDir, loadConfig } from '../config.js';
import { GraphicsStore } from '../graphics/store.js';
import { ObsActionSchema, executeActions, validateActions } from '../obs/actions.js';
import { withObs } from '../obs/client.js';
import { getObsInventory } from '../obs/inventory.js';
import { captureObsScreenshot } from '../obs/screenshot.js';
import { TrackerStore } from '../trackers/store.js';

function textResponse(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResponse(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: message }],
  };
}

async function main() {
  const server = new McpServer({
    name: 'agent-ia-obs',
    version: '0.2.1',
  });

  const graphicsStore = new GraphicsStore(getGraphicsDir());
  const trackerStore = new TrackerStore(getTrackersDir());

  server.registerTool(
    'obs_get_inventory',
    {
      title: 'Leer inventario de OBS',
      description:
        'Obtiene el inventario completo de OBS Studio: escenas, fuentes, transformaciones, audio, salidas activas y Modo Estudio.',
    },
    async () => {
      try {
        const config = await loadConfig();
        const inventory = await withObs(config.obs, (obs) => getObsInventory(obs));
        return textResponse(inventory);
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  server.registerTool(
    'obs_capture_preview',
    {
      title: 'Capturar Previo o Programa de OBS',
      description:
        'Toma una captura PNG de una escena o fuente de OBS (por defecto Previo si el Modo Estudio esta activo, o Programa en caso contrario).',
      inputSchema: {
        sourceName: z.string().optional().describe('Nombre de la escena o fuente a capturar (opcional).'),
        width: z.number().int().min(160).max(1920).optional().describe('Ancho en pixeles de la captura (por defecto 960).'),
      },
    },
    async ({ sourceName, width }) => {
      try {
        const config = await loadConfig();
        const shot = await withObs(config.obs, (obs) => captureObsScreenshot(obs, sourceName, width ?? 960));
        return {
          content: [
            {
              type: 'text' as const,
              text: `Captura tomada de "${shot.sourceName}" (${shot.mimeType}).`,
            },
            {
              type: 'image' as const,
              data: shot.base64,
              mimeType: shot.mimeType,
            },
          ],
        };
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  server.registerTool(
    'obs_validate_plan',
    {
      title: 'Validar plan de acciones OBS',
      description:
        'Valida una lista de acciones tipadas contra el estado actual de OBS sin aplicar cambios (comprueba Modo Estudio, Programa y salidas activas).',
      inputSchema: {
        actions: z.array(ObsActionSchema).describe('Lista de acciones OBS a validar.'),
        allowProgramMutation: z
          .boolean()
          .optional()
          .describe('Permitir modificar la escena en Programa aun con Modo Estudio activo.'),
      },
    },
    async ({ actions, allowProgramMutation }) => {
      try {
        const config = await loadConfig();
        const inventory = await withObs(config.obs, (obs) => getObsInventory(obs));
        const validation = validateActions(actions, inventory, { allowProgramMutation });
        return textResponse(validation);
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  server.registerTool(
    'obs_execute_actions',
    {
      title: 'Ejecutar acciones en OBS',
      description:
        'Valida y ejecuta secuencialmente acciones tipadas en OBS Studio (crear escenas, fuentes, mover/escalar, audio, Modo Estudio, grafismos o salidas).',
      inputSchema: {
        actions: z.array(ObsActionSchema).min(1).describe('Lista ordenada de acciones a ejecutar en OBS.'),
        allowProgramMutation: z
          .boolean()
          .optional()
          .describe('Autorizar cambios sobre la escena que esta actualmente en Programa.'),
      },
    },
    async ({ actions, allowProgramMutation }) => {
      try {
        const config = await loadConfig();
        const serverBaseUrl = `http://127.0.0.1:${config.server.port}`;
        const result = await withObs(config.obs, async (obs) => {
          const inventory = await getObsInventory(obs);
          return executeActions(obs, actions, inventory, graphicsStore, trackerStore, serverBaseUrl, {
            allowProgramMutation,
          });
        });
        return textResponse(result);
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  server.registerTool(
    'obs_upsert_graphic',
    {
      title: 'Crear o actualizar grafismo animado',
      description:
        'Guarda un overlay HTML/CSS/JS versionado y lo asigna como Browser Source en una escena de OBS.',
      inputSchema: {
        scene: z.string().min(1).describe('Escena destino en OBS.'),
        source: z.string().min(1).describe('Nombre de la fuente Browser Source en OBS.'),
        graphicId: z.string().min(1).describe('Identificador slug del grafismo (ej. lower-third-invitado).'),
        title: z.string().min(1).describe('Titulo descriptivo del grafismo.'),
        html: z.string().min(1).describe('Markup HTML del overlay.'),
        css: z.string().optional().describe('Estilos CSS del overlay.'),
        js: z.string().optional().describe('Codigo JavaScript opcional del overlay.'),
        width: z.number().int().min(64).max(7680).optional(),
        height: z.number().int().min(64).max(4320).optional(),
        allowProgramMutation: z.boolean().optional(),
      },
    },
    async ({ scene, source, graphicId, title, html, css, js, width, height, allowProgramMutation }) => {
      try {
        const config = await loadConfig();
        const serverBaseUrl = `http://127.0.0.1:${config.server.port}`;
        const result = await withObs(config.obs, async (obs) => {
          const inventory = await getObsInventory(obs);
          return executeActions(
            obs,
            [{ kind: 'upsert_graphic', scene, source, graphicId, title, html, css, js, width, height }],
            inventory,
            graphicsStore,
            trackerStore,
            serverBaseUrl,
            { allowProgramMutation },
          );
        });
        return textResponse(result);
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  server.registerTool(
    'obs_restore_graphic',
    {
      title: 'Restaurar version de grafismo',
      description: 'Restaura la version anterior (o una version especifica) de un grafismo animado en OBS.',
      inputSchema: {
        scene: z.string().min(1),
        source: z.string().min(1),
        graphicId: z.string().min(1),
        version: z.number().int().positive().optional(),
        allowProgramMutation: z.boolean().optional(),
      },
    },
    async ({ scene, source, graphicId, version, allowProgramMutation }) => {
      try {
        const config = await loadConfig();
        const serverBaseUrl = `http://127.0.0.1:${config.server.port}`;
        const result = await withObs(config.obs, async (obs) => {
          const inventory = await getObsInventory(obs);
          return executeActions(
            obs,
            [{ kind: 'restore_graphic', scene, source, graphicId, version }],
            inventory,
            graphicsStore,
            trackerStore,
            serverBaseUrl,
            { allowProgramMutation },
          );
        });
        return textResponse(result);
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  server.registerTool(
    'obs_list_graphics',
    {
      title: 'Listar grafismos guardados',
      description: 'Devuelve la lista de grafismos animados guardados localmente con su version actual.',
    },
    async () => {
      try {
        const items = await graphicsStore.list();
        return textResponse({ graphics: items });
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  server.registerTool(
    'obs_upsert_tracker',
    {
      title: 'Crear o actualizar tracker en vivo',
      description:
        'Crea o actualiza un tracker en tiempo real (meta/goal, contador, marcador/scoreboard, temporizador o lista) y lo coloca como Browser Source en una escena de OBS.',
      inputSchema: {
        scene: z.string().min(1),
        source: z.string().min(1),
        trackerId: z.string().min(1),
        title: z.string().min(1),
        type: z.enum(['goal', 'counter', 'scoreboard', 'timer', 'custom']),
        theme: z.enum(['broadcast', 'minimal', 'gaming']).optional(),
        accentColor: z.string().optional(),
        width: z.number().int().min(120).max(3840).optional(),
        height: z.number().int().min(60).max(2160).optional(),
        data: z.record(z.unknown()).optional(),
        allowProgramMutation: z.boolean().optional(),
      },
    },
    async ({ scene, source, trackerId, title, type, theme, accentColor, width, height, data, allowProgramMutation }) => {
      try {
        const config = await loadConfig();
        const serverBaseUrl = `http://127.0.0.1:${config.server.port}`;
        const result = await withObs(config.obs, async (obs) => {
          const inventory = await getObsInventory(obs);
          return executeActions(
            obs,
            [{ kind: 'upsert_tracker', scene, source, trackerId, title, type, theme, accentColor, width, height, data }],
            inventory,
            graphicsStore,
            trackerStore,
            serverBaseUrl,
            { allowProgramMutation },
          );
        });
        return textResponse(result);
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  server.registerTool(
    'obs_update_tracker',
    {
      title: 'Actualizar valores de un tracker en vivo',
      description:
        'Incrementa o modifica los datos de un tracker existente sin recargar la fuente en OBS (se refleja en <1s).',
      inputSchema: {
        trackerId: z.string().min(1),
        delta: z.number().optional().describe('Suma o resta a data.current (ej. +1 o -1).'),
        title: z.string().optional(),
        accentColor: z.string().optional(),
        theme: z.enum(['broadcast', 'minimal', 'gaming']).optional(),
        data: z.record(z.unknown()).optional(),
      },
    },
    async ({ trackerId, delta, title, accentColor, theme, data }) => {
      try {
        const record = await trackerStore.patch(trackerId, { delta, title, accentColor, theme, data });
        return textResponse(record);
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  server.registerTool(
    'obs_list_trackers',
    {
      title: 'Listar trackers en vivo',
      description: 'Devuelve la lista de trackers configurados actualmente.',
    },
    async () => {
      try {
        const trackers = await trackerStore.list();
        return textResponse({ trackers });
      } catch (err) {
        return errorResponse(err);
      }
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[agent-ia-obs-mcp] Servidor MCP listo en stdio.');
}

main().catch((err) => {
  console.error('[agent-ia-obs-mcp] Error fatal:', err);
  process.exit(1);
});
