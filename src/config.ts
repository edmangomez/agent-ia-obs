import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export type ProviderId = 'opencode' | 'antigravity' | 'openai-compat';

export interface AppConfig {
  obs: {
    host: string;
    port: number;
    password: string;
  };
  server: {
    port: number;
  };
  provider: ProviderId;
  opencode: {
    attachUrl: string;
    model: string;
    binary: string;
  };
  antigravity: {
    lsAddress: string;
    csrfToken: string;
    model: string;
  };
  openaiCompat: {
    baseUrl: string;
    apiKey: string;
    model: string;
  };
}

export interface MaskedAppConfig extends AppConfig {
  secretsConfigured: {
    obsPassword: boolean;
    antigravityCsrfToken: boolean;
    openaiApiKey: boolean;
  };
}

const SECRET_MASK = '********';

export function getDataDir(): string {
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    return join(process.env.LOCALAPPDATA, 'AgentIAOBS');
  }
  return join(homedir(), '.config', 'agent-ia-obs');
}

export function getConfigPath(): string {
  return join(getDataDir(), 'config.json');
}

export function getGraphicsDir(): string {
  return join(getDataDir(), 'graphics');
}

export function getTrackersDir(): string {
  return join(getDataDir(), 'trackers');
}

export function defaultConfig(): AppConfig {
  return {
    obs: {
      host: '127.0.0.1',
      port: 4455,
      password: '',
    },
    server: {
      port: 47832,
    },
    provider: 'opencode',
    opencode: {
      attachUrl: '',
      model: '',
      binary: '',
    },
    antigravity: {
      lsAddress: '',
      csrfToken: '',
      model: 'flash',
    },
    openaiCompat: {
      baseUrl: 'http://127.0.0.1:11434/v1',
      apiKey: '',
      model: '',
    },
  };
}

function mergeConfig(base: AppConfig, partial: Partial<AppConfig> | null | undefined): AppConfig {
  if (!partial || typeof partial !== 'object') return base;
  const provider: ProviderId =
    partial.provider === 'opencode' || partial.provider === 'antigravity' || partial.provider === 'openai-compat'
      ? partial.provider
      : base.provider;

  return {
    obs: {
      host: typeof partial.obs?.host === 'string' && partial.obs.host.trim() ? partial.obs.host.trim() : base.obs.host,
      port: typeof partial.obs?.port === 'number' && Number.isFinite(partial.obs.port) ? partial.obs.port : base.obs.port,
      password: typeof partial.obs?.password === 'string' ? partial.obs.password : base.obs.password,
    },
    server: {
      port:
        typeof partial.server?.port === 'number' && Number.isFinite(partial.server.port)
          ? partial.server.port
          : base.server.port,
    },
    provider,
    opencode: {
      attachUrl: typeof partial.opencode?.attachUrl === 'string' ? partial.opencode.attachUrl.trim() : base.opencode.attachUrl,
      model: typeof partial.opencode?.model === 'string' ? partial.opencode.model.trim() : base.opencode.model,
      binary: typeof partial.opencode?.binary === 'string' ? partial.opencode.binary.trim() : base.opencode.binary,
    },
    antigravity: {
      lsAddress:
        typeof partial.antigravity?.lsAddress === 'string'
          ? partial.antigravity.lsAddress.trim()
          : base.antigravity.lsAddress,
      csrfToken: typeof partial.antigravity?.csrfToken === 'string' ? partial.antigravity.csrfToken : base.antigravity.csrfToken,
      model:
        typeof partial.antigravity?.model === 'string' && partial.antigravity.model.trim()
          ? partial.antigravity.model.trim()
          : base.antigravity.model,
    },
    openaiCompat: {
      baseUrl:
        typeof partial.openaiCompat?.baseUrl === 'string' && partial.openaiCompat.baseUrl.trim()
          ? partial.openaiCompat.baseUrl.trim().replace(/\/+$/, '')
          : base.openaiCompat.baseUrl,
      apiKey: typeof partial.openaiCompat?.apiKey === 'string' ? partial.openaiCompat.apiKey : base.openaiCompat.apiKey,
      model: typeof partial.openaiCompat?.model === 'string' ? partial.openaiCompat.model.trim() : base.openaiCompat.model,
    },
  };
}

function applyEnvOverrides(config: AppConfig): AppConfig {
  const next = structuredClone(config);
  if (process.env.OBS_WS_HOST) next.obs.host = process.env.OBS_WS_HOST.trim();
  if (process.env.OBS_WS_PORT) {
    const port = Number(process.env.OBS_WS_PORT);
    if (Number.isFinite(port) && port > 0) next.obs.port = port;
  }
  if (process.env.OBS_WS_PASSWORD !== undefined) next.obs.password = process.env.OBS_WS_PASSWORD;
  if (process.env.PORT) {
    const port = Number(process.env.PORT);
    if (Number.isFinite(port) && port > 0) next.server.port = port;
  }
  if (process.env.ANTIGRAVITY_LS_ADDRESS) next.antigravity.lsAddress = process.env.ANTIGRAVITY_LS_ADDRESS.trim();
  if (process.env.ANTIGRAVITY_CSRF_TOKEN) next.antigravity.csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (process.env.OPENAI_BASE_URL) next.openaiCompat.baseUrl = process.env.OPENAI_BASE_URL.trim().replace(/\/+$/, '');
  if (process.env.OPENAI_API_KEY !== undefined) next.openaiCompat.apiKey = process.env.OPENAI_API_KEY;
  if (process.env.OPENAI_MODEL) next.openaiCompat.model = process.env.OPENAI_MODEL.trim();
  if (process.env.OPENCODE_BINARY !== undefined) next.opencode.binary = process.env.OPENCODE_BINARY.trim();
  return next;
}

export async function loadStoredConfig(): Promise<AppConfig> {
  const base = defaultConfig();
  const path = getConfigPath();
  try {
    const raw = await readFile(path, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AppConfig>;
    return mergeConfig(base, parsed);
  } catch {
    return base;
  }
}

export async function loadConfig(): Promise<AppConfig> {
  const stored = await loadStoredConfig();
  return applyEnvOverrides(stored);
}

export async function saveConfig(
  incoming: Partial<AppConfig> & {
    clearSecrets?: { obsPassword?: boolean; antigravityCsrfToken?: boolean; openaiApiKey?: boolean };
  },
): Promise<AppConfig> {
  const current = await loadStoredConfig();

  const resolveSecret = (incomingVal: unknown, existingVal: string, clearFlag?: boolean): string => {
    if (clearFlag) return '';
    if (typeof incomingVal !== 'string') return existingVal;
    if (incomingVal === '' || incomingVal === SECRET_MASK) return existingVal;
    return incomingVal;
  };

  const merged = mergeConfig(current, {
    ...incoming,
    obs: incoming.obs
      ? {
          ...incoming.obs,
          password: resolveSecret(incoming.obs.password, current.obs.password, incoming.clearSecrets?.obsPassword),
        }
      : undefined,
    antigravity: incoming.antigravity
      ? {
          ...incoming.antigravity,
          csrfToken: resolveSecret(
            incoming.antigravity.csrfToken,
            current.antigravity.csrfToken,
            incoming.clearSecrets?.antigravityCsrfToken,
          ),
        }
      : undefined,
    openaiCompat: incoming.openaiCompat
      ? {
          ...incoming.openaiCompat,
          apiKey: resolveSecret(
            incoming.openaiCompat.apiKey,
            current.openaiCompat.apiKey,
            incoming.clearSecrets?.openaiApiKey,
          ),
        }
      : undefined,
  });

  const path = getConfigPath();
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(merged, null, 2), 'utf8');
  return applyEnvOverrides(merged);
}

export function maskConfig(config: AppConfig): MaskedAppConfig {
  return {
    ...structuredClone(config),
    obs: {
      ...config.obs,
      password: config.obs.password ? SECRET_MASK : '',
    },
    antigravity: {
      ...config.antigravity,
      csrfToken: config.antigravity.csrfToken ? SECRET_MASK : '',
    },
    openaiCompat: {
      ...config.openaiCompat,
      apiKey: config.openaiCompat.apiKey ? SECRET_MASK : '',
    },
    secretsConfigured: {
      obsPassword: Boolean(config.obs.password),
      antigravityCsrfToken: Boolean(config.antigravity.csrfToken),
      openaiApiKey: Boolean(config.openaiCompat.apiKey),
    },
  };
}
