import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { getGraphicsDir, loadConfig } from '../config.js';
import { GraphicsStore } from '../graphics/store.js';
import { ObsActionSchema, executeActions, validateActions } from '../obs/actions.js';
import { withObs } from '../obs/client.js';
import { getObsInventory } from '../obs/inventory.js';
import { captureObsScreenshot } from '../obs/screenshot.js';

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
    version: '0.1.0',
  });

  const graphicsStore = new GraphicsStore(getGraphicsDir());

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
          return executeActions(obs, actions, inventory, graphicsStore, serverBaseUrl, {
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

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[agent-ia-obs-mcp] Servidor MCP listo en stdio.');
}

main().catch((err) => {
  console.error('[agent-ia-obs-mcp] Error fatal:', err);
  process.exit(1);
});
