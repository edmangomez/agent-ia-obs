import { createHash, randomUUID } from 'node:crypto';
import type { AppConfig } from '../config.js';

export interface ObsClient {
  request<T = Record<string, unknown>>(requestType: string, requestData?: Record<string, unknown>): Promise<T>;
  close(): void;
}

interface ObsWebSocketMessage {
  op: number;
  d: {
    authentication?: { salt: string; challenge: string };
    requestId?: string;
    requestStatus?: { result: boolean; code: number; comment?: string };
    responseData?: unknown;
  };
}

function sha256Base64(text: string): string {
  return createHash('sha256').update(text).digest('base64');
}

export async function connectObs(obsConfig: AppConfig['obs']): Promise<ObsClient> {
  const url = `ws://${obsConfig.host}:${obsConfig.port}`;
  const socket = new WebSocket(url);

  const pending = new Map<
    string,
    (response: ObsWebSocketMessage['d'] | null, error?: Error) => void
  >();

  let resolveReady!: () => void;
  let rejectReady!: (err: Error) => void;
  let settled = false;

  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    rejectReady = (err: Error) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    };
  });

  const connectTimeout = setTimeout(() => {
    rejectReady(
      new Error(`OBS no responde en ${url}. Verifica que OBS este abierto y el servidor WebSocket este activo.`),
    );
    try {
      socket.close();
    } catch {
      // ignore close errors
    }
  }, 5000);

  socket.addEventListener('error', () => {
    rejectReady(new Error(`No se pudo conectar a OBS WebSocket en ${url}.`));
  });

  socket.addEventListener('close', () => {
    const error = new Error('OBS cerro la conexion WebSocket. Verifica la contrasena y el puerto.');
    rejectReady(error);
    for (const finish of pending.values()) {
      finish(null, error);
    }
    pending.clear();
  });

  socket.addEventListener('message', (event) => {
    let parsed: ObsWebSocketMessage;
    try {
      parsed = JSON.parse(String(event.data)) as ObsWebSocketMessage;
    } catch {
      return;
    }

    if (parsed.op === 0) {
      const auth = parsed.d.authentication;
      const authentication = auth
        ? sha256Base64(sha256Base64(obsConfig.password + auth.salt) + auth.challenge)
        : undefined;
      socket.send(
        JSON.stringify({
          op: 1,
          d: {
            rpcVersion: 1,
            authentication,
            eventSubscriptions: 0,
          },
        }),
      );
      return;
    }

    if (parsed.op === 2) {
      resolveReady();
      return;
    }

    if (parsed.op === 7 && parsed.d.requestId) {
      const handler = pending.get(parsed.d.requestId);
      handler?.(parsed.d);
    }
  });

  try {
    await ready;
  } catch (err) {
    try {
      socket.close();
    } catch {
      // ignore
    }
    throw err;
  } finally {
    clearTimeout(connectTimeout);
  }

  return {
    close() {
      try {
        socket.close();
      } catch {
        // ignore
      }
    },
    request<T = Record<string, unknown>>(
      requestType: string,
      requestData: Record<string, unknown> = {},
    ): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const requestId = randomUUID();
        const waitMs = /^(Create|Set|Press|Start|Stop)|Screenshot$/.test(requestType) ? 15000 : 5000;

        const finish = (response: ObsWebSocketMessage['d'] | null, error?: Error) => {
          clearTimeout(timer);
          pending.delete(requestId);
          if (error) {
            reject(error);
            return;
          }
          if (!response?.requestStatus?.result) {
            const comment = response?.requestStatus?.comment || String(response?.requestStatus?.code ?? 'unknown');
            reject(new Error(`${requestType}: ${comment}`));
            return;
          }
          resolve((response.responseData ?? {}) as T);
        };

        const timer = setTimeout(() => {
          finish(
            null,
            new Error(`OBS no respondio a ${requestType} en ${waitMs / 1000}s.`),
          );
        }, waitMs);

        pending.set(requestId, finish);
        try {
          socket.send(
            JSON.stringify({
              op: 6,
              d: {
                requestType,
                requestId,
                requestData,
              },
            }),
          );
        } catch (err) {
          finish(null, err instanceof Error ? err : new Error(String(err)));
        }
      });
    },
  };
}

export async function withObs<T>(obsConfig: AppConfig['obs'], fn: (obs: ObsClient) => Promise<T>): Promise<T> {
  const client = await connectObs(obsConfig);
  try {
    return await fn(client);
  } finally {
    client.close();
  }
}
