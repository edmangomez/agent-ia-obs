import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { getGraphicsDir, getTrackersDir, loadConfig, maskConfig, saveConfig, type ProviderId } from '../config.js';
import { GraphicsStore } from '../graphics/store.js';
import { ObsActionSchema, executeActions, validateActions } from '../obs/actions.js';
import { withObs } from '../obs/client.js';
import { getObsInventory } from '../obs/inventory.js';
import { captureObsScreenshot } from '../obs/screenshot.js';
import { getAllProvidersHealth, getProvider } from '../providers/registry.js';
import { TrackerStore } from '../trackers/store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = resolve(__dirname, '..', '..', '..');
const PUBLIC_DIR = join(PROJECT_ROOT, 'public');

const graphicsStore = new GraphicsStore(getGraphicsDir());
const trackerStore = new TrackerStore(getTrackersDir());

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function sendStaticFile(res: ServerResponse, filePath: string, contentType: string): Promise<void> {
  try {
    const content = await readFile(filePath, 'utf8');
    res.writeHead(200, {
      'Content-Type': `${contentType}; charset=utf-8`,
      'Cache-Control': 'no-store',
    });
    res.end(content);
  } catch {
    sendJson(res, 404, { error: 'Archivo no encontrado.' });
  }
}

async function readJsonBody(req: IncomingMessage, maxBytes = 256 * 1024): Promise<Record<string, unknown>> {
  let total = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error('El cuerpo de la peticion supera el limite permitido.');
    }
    chunks.push(buf);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  return JSON.parse(text) as Record<string, unknown>;
}

function isAllowedHost(hostHeader: string | undefined, port: number): boolean {
  if (!hostHeader) return false;
  return hostHeader === `127.0.0.1:${port}` || hostHeader === `localhost:${port}`;
}

const ChatRequestSchema = z.object({
  prompt: z.string().min(1),
  provider: z.enum(['opencode', 'antigravity', 'openai-compat']).optional(),
  includePreview: z.boolean().optional(),
  sessionId: z.string().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      }),
    )
    .optional(),
});

const ApplyRequestSchema = z.object({
  actions: z.array(ObsActionSchema),
  allowProgramMutation: z.boolean().optional(),
});

export async function startServer() {
  const initialConfig = await loadConfig();
  const port = initialConfig.server.port;

  const server = createServer(async (req, res) => {
    try {
      const config = await loadConfig();
      const activePort = config.server.port;
      if (!isAllowedHost(req.headers.host, activePort) && !isAllowedHost(req.headers.host, port)) {
        sendJson(res, 403, { error: 'Host no permitido.' });
        return;
      }

      const method = req.method ?? 'GET';
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
      const pathname = url.pathname;

      if (method === 'GET' && pathname === '/') {
        await sendStaticFile(res, join(PUBLIC_DIR, 'index.html'), 'text/html');
        return;
      }
      if (method === 'GET' && pathname === '/styles.css') {
        await sendStaticFile(res, join(PUBLIC_DIR, 'styles.css'), 'text/css');
        return;
      }
      if (method === 'GET' && pathname === '/app.js') {
        await sendStaticFile(res, join(PUBLIC_DIR, 'app.js'), 'application/javascript');
        return;
      }
      if (method === 'GET' && pathname.startsWith('/graphic/')) {
        await sendStaticFile(res, join(PUBLIC_DIR, 'graphic.html'), 'text/html');
        return;
      }
      if (method === 'GET' && pathname.startsWith('/tracker/')) {
        await sendStaticFile(res, join(PUBLIC_DIR, 'tracker.html'), 'text/html');
        return;
      }

      if (method === 'GET' && pathname === '/api/health') {
        const providers = await getAllProvidersHealth(config);
        let obsStatus: { connected: boolean; detail: string; studioModeEnabled?: boolean; program?: string; preview?: string | null } = {
          connected: false,
          detail: 'Sin verificar',
        };
        try {
          const inv = await withObs(config.obs, (obs) => getObsInventory(obs));
          obsStatus = {
            connected: true,
            detail: `OBS ${inv.obsVersion} (WS ${inv.websocketVersion})`,
            studioModeEnabled: inv.studioModeEnabled,
            program: inv.currentProgramSceneName,
            preview: inv.currentPreviewSceneName,
          };
        } catch (err) {
          obsStatus = {
            connected: false,
            detail: err instanceof Error ? err.message : String(err),
          };
        }

        sendJson(res, 200, {
          ok: true,
          appName: 'Agent IA OBS',
          serverPort: port,
          activeProvider: config.provider,
          obs: obsStatus,
          providers,
          projectRoot: PROJECT_ROOT,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/config') {
        sendJson(res, 200, maskConfig(config));
        return;
      }

      if (method === 'POST' && pathname === '/api/config') {
        const body = await readJsonBody(req);
        const saved = await saveConfig(body);
        sendJson(res, 200, maskConfig(saved));
        return;
      }

      if (method === 'GET' && pathname === '/api/obs/inventory') {
        const inventory = await withObs(config.obs, (obs) => getObsInventory(obs));
        sendJson(res, 200, inventory);
        return;
      }

      if (method === 'GET' && pathname === '/api/obs/preview') {
        const source = url.searchParams.get('source') ?? undefined;
        const shot = await withObs(config.obs, (obs) => captureObsScreenshot(obs, source, 960));
        sendJson(res, 200, {
          sourceName: shot.sourceName,
          dataUrl: shot.dataUrl,
          mimeType: shot.mimeType,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/chat') {
        const rawBody = await readJsonBody(req);
        const parsed = ChatRequestSchema.parse(rawBody);
        const providerId: ProviderId = parsed.provider ?? config.provider;
        const provider = getProvider(providerId);

        let inventory = null;
        let screenshot = null;
        let obsWarning: string | undefined;

        try {
          const obsResult = await withObs(config.obs, async (obs) => {
            const inv = await getObsInventory(obs);
            const shot = parsed.includePreview ? await captureObsScreenshot(obs, undefined, 960) : null;
            return { inv, shot };
          });
          inventory = obsResult.inv;
          screenshot = obsResult.shot;
        } catch (err) {
          obsWarning = err instanceof Error ? err.message : String(err);
        }

        const plan = await provider.generatePlan(config, {
          prompt: parsed.prompt,
          history: parsed.history ?? [],
          inventory,
          screenshot,
          sessionId: parsed.sessionId,
        });

        const validation = inventory
          ? validateActions(plan.actions, inventory)
          : {
              valid: plan.actions.length === 0,
              errors: plan.actions.length > 0 ? ['OBS no esta conectado para validar o aplicar estas acciones.'] : [],
              warnings: obsWarning ? [obsWarning] : [],
              requiresProgramOverride: false,
            };

        sendJson(res, 200, {
          provider: providerId,
          message: plan.message,
          actions: plan.actions,
          validation,
          sessionId: plan.sessionId,
          previewCaptured: screenshot ? screenshot.sourceName : null,
          obsWarning,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/apply') {
        const rawBody = await readJsonBody(req);
        const parsed = ApplyRequestSchema.parse(rawBody);
        const serverBaseUrl = `http://127.0.0.1:${port}`;

        const output = await withObs(config.obs, async (obs) => {
          const inventory = await getObsInventory(obs);
          const result = await executeActions(
            obs,
            parsed.actions,
            inventory,
            graphicsStore,
            trackerStore,
            serverBaseUrl,
            {
              allowProgramMutation: parsed.allowProgramMutation,
            },
          );
          const refreshedInventory = await getObsInventory(obs);
          return { result, inventory: refreshedInventory };
        });

        sendJson(res, output.result.ok ? 200 : 409, {
          ...output.result,
          inventory: output.inventory,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/graphics') {
        const list = await graphicsStore.list();
        sendJson(res, 200, { graphics: list });
        return;
      }

      if (method === 'GET' && pathname.startsWith('/api/graphics/')) {
        const id = decodeURIComponent(pathname.slice('/api/graphics/'.length));
        const record = await graphicsStore.get(id);
        if (!record) {
          sendJson(res, 404, { error: `Grafismo "${id}" no encontrado.` });
          return;
        }
        sendJson(res, 200, record);
        return;
      }

      if (method === 'POST' && pathname.startsWith('/api/graphics/') && pathname.endsWith('/restore')) {
        const idPart = pathname.slice('/api/graphics/'.length, -'/restore'.length);
        const id = decodeURIComponent(idPart);
        const body = await readJsonBody(req);
        const version = typeof body.version === 'number' ? body.version : undefined;
        const record = await graphicsStore.restore(id, version);
        sendJson(res, 200, record);
        return;
      }

      if (method === 'GET' && pathname === '/api/trackers') {
        const list = await trackerStore.list();
        sendJson(res, 200, { trackers: list });
        return;
      }

      if (method === 'GET' && pathname.startsWith('/api/trackers/')) {
        const id = decodeURIComponent(pathname.slice('/api/trackers/'.length));
        const record = await trackerStore.get(id);
        if (!record) {
          sendJson(res, 404, { error: `Tracker "${id}" no encontrado.` });
          return;
        }
        sendJson(res, 200, record);
        return;
      }

      if (method === 'POST' && pathname.startsWith('/api/trackers/')) {
        const id = decodeURIComponent(pathname.slice('/api/trackers/'.length));
        const body = await readJsonBody(req);
        const record = await trackerStore.patch(id, {
          delta: typeof body.delta === 'number' ? body.delta : undefined,
          title: typeof body.title === 'string' ? body.title : undefined,
          accentColor: typeof body.accentColor === 'string' ? body.accentColor : undefined,
          theme:
            body.theme === 'broadcast' || body.theme === 'minimal' || body.theme === 'gaming'
              ? body.theme
              : undefined,
          data: body.data && typeof body.data === 'object' ? (body.data as Record<string, unknown>) : undefined,
        });
        sendJson(res, 200, record);
        return;
      }

      sendJson(res, 404, { error: 'Ruta no encontrada.' });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, 400, { error: message });
    }
  });

  await new Promise<void>((resolveListen) => {
    server.listen(port, '127.0.0.1', () => resolveListen());
  });

  console.log(`Agent IA OBS escuchando en http://127.0.0.1:${port}/`);
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Error al iniciar el servidor:', err);
    process.exit(1);
  });
}
