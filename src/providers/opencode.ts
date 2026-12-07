import { spawn } from 'node:child_process';
import { readdir, stat, unlink } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import type { AppConfig } from '../config.js';
import { saveTempScreenshot } from '../obs/screenshot.js';
import { buildObsPlannerPrompt, extractPlanFromText } from './prompt.js';
import type { AIProvider, ChatTurnInput, PlanResponse, ProviderHealth } from './types.js';

export type OpenCodeBinarySource =
  | 'configured'
  | 'path'
  | 'opencode-desktop-cli'
  | 'opencode-desktop-resources';

export interface ResolveOpenCodeOptions {
  platform?: NodeJS.Platform;
  pathEnv?: string;
  pathext?: string;
  appData?: string;
  localAppData?: string;
}

export type ResolvedOpenCodeBinary =
  | {
      found: true;
      path: string;
      source: OpenCodeBinarySource;
      label: string;
      checkedPaths: string[];
    }
  | {
      found: false;
      checkedPaths: string[];
    };

export interface BuildOpenCodeArgsInput {
  majorVersion: number | null;
  attachUrl?: string;
  model?: string;
  sessionId?: string;
  screenshotPath?: string | null;
  prompt: string;
  passPromptViaStdin?: boolean;
}

export interface DetectedOpenCode {
  resolved: ResolvedOpenCodeBinary;
  versionRaw?: string;
  versionDisplay?: string;
  majorVersion: number | null;
  probeError?: string;
}

interface OpenCodeCacheEntry {
  key: string;
  checkedAt: number;
  detected: DetectedOpenCode;
}

const CACHE_TTL_MS = 30_000;
let openCodeCache: OpenCodeCacheEntry | null = null;

export function clearOpenCodeCache(): void {
  openCodeCache = null;
}

export function isWindowsBatchFile(binPath: string, platform: NodeJS.Platform = process.platform): boolean {
  return platform === 'win32' && /\.(cmd|bat)$/i.test(binPath.trim());
}

export function quoteWindowsCmdArg(arg: string): string {
  if (arg.length === 0) return '""';
  if (!/[\s"&|<>()^%]/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '""')}"`;
}

export function parseOpenCodeMajorVersion(versionOutput: string): number | null {
  const match = versionOutput.match(/v?(\d+)\.(\d+)\.(\d+)/i);
  if (!match) return null;
  const major = Number(match[1]);
  return Number.isFinite(major) ? major : null;
}

export function formatOpenCodeVersion(versionOutput: string): string {
  const trimmed = versionOutput.trim();
  if (!trimmed) return 'disponible';
  const stripped = trimmed.replace(/^opencode\s+/i, '').trim();
  return stripped || trimmed;
}

function parseSemverTuple(name: string): [number, number, number] | null {
  const match = name.match(/^v?(\d+)\.(\d+)\.(\d+)/i);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

async function isExistingFile(filePath: string): Promise<boolean> {
  try {
    const info = await stat(filePath);
    return info.isFile();
  } catch {
    return false;
  }
}

function getWindowsSearchExtensions(pathext?: string): string[] {
  const raw = (pathext ?? process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM')
    .split(';')
    .map((ext) => ext.trim().toLowerCase())
    .filter(Boolean);
  const prioritized = ['.exe', '.cmd', '.bat'];
  const rest = raw.filter((ext) => !prioritized.includes(ext));
  return [...prioritized, ...rest];
}

async function findInPath(
  commandName: string,
  platform: NodeJS.Platform,
  pathEnv: string,
  pathext?: string,
): Promise<string | null> {
  const dirs = pathEnv
    .split(platform === 'win32' ? ';' : delimiter)
    .map((d) => d.trim().replace(/^"(.*)"$/, '$1'))
    .filter(Boolean);

  if (dirs.length === 0) return null;

  const hasExt = /\.[a-z0-9]+$/i.test(commandName);
  const exts = platform === 'win32' && !hasExt ? getWindowsSearchExtensions(pathext) : [''];

  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = join(dir, `${commandName}${ext}`);
      if (await isExistingFile(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

async function findDesktopCliVersion(cliDir: string): Promise<string | null> {
  try {
    const entries = await readdir(cliDir, { withFileTypes: true });
    const candidates: Array<{
      name: string;
      exePath: string;
      semver: [number, number, number] | null;
      mtimeMs: number;
    }> = [];

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const exePath = join(cliDir, entry.name, 'opencode-cli.exe');
      try {
        const st = await stat(exePath);
        if (!st.isFile()) continue;
        candidates.push({
          name: entry.name,
          exePath,
          semver: parseSemverTuple(entry.name),
          mtimeMs: st.mtimeMs,
        });
      } catch {
        // Ignore missing opencode-cli.exe inside entry
      }
    }

    if (candidates.length === 0) return null;

    candidates.sort((a, b) => {
      if (a.semver && !b.semver) return -1;
      if (!a.semver && b.semver) return 1;
      if (a.semver && b.semver) {
        for (let i = 0; i < 3; i += 1) {
          if (a.semver[i] !== b.semver[i]) return b.semver[i] - a.semver[i];
        }
      }
      if (a.mtimeMs !== b.mtimeMs) return b.mtimeMs - a.mtimeMs;
      return b.name.localeCompare(a.name);
    });

    return candidates[0].exePath;
  } catch {
    return null;
  }
}

export async function resolveOpenCodeBinary(
  configuredBinary?: string,
  options: ResolveOpenCodeOptions = {},
): Promise<ResolvedOpenCodeBinary> {
  const platform = options.platform ?? process.platform;
  const pathEnv = options.pathEnv ?? process.env.PATH ?? '';
  const pathext = options.pathext ?? process.env.PATHEXT;
  const appData = options.appData ?? process.env.APPDATA ?? '';
  const localAppData = options.localAppData ?? process.env.LOCALAPPDATA ?? '';

  const trimmed = (configuredBinary ?? '').trim();
  const isDefault = trimmed === '' || /^opencode(\.exe)?$/i.test(trimmed);
  const checkedPaths: string[] = [];

  if (!isDefault) {
    const looksLikePath = /[\\/]/.test(trimmed) || (platform === 'win32' && /^[a-zA-Z]:/.test(trimmed));
    if (looksLikePath) {
      checkedPaths.push(trimmed);
      if (await isExistingFile(trimmed)) {
        return {
          found: true,
          path: trimmed,
          source: 'configured',
          label: 'CLI configurado',
          checkedPaths,
        };
      }
      return { found: false, checkedPaths };
    }

    checkedPaths.push(`PATH (${trimmed})`);
    const match = await findInPath(trimmed, platform, pathEnv, pathext);
    if (match) {
      return {
        found: true,
        path: match,
        source: 'configured',
        label: 'CLI configurado',
        checkedPaths,
      };
    }
    return { found: false, checkedPaths };
  }

  checkedPaths.push('PATH (opencode)');
  const pathMatch = await findInPath('opencode', platform, pathEnv, pathext);
  if (pathMatch) {
    return {
      found: true,
      path: pathMatch,
      source: 'path',
      label: 'CLI local',
      checkedPaths,
    };
  }

  if (platform === 'win32') {
    if (appData) {
      const cliDir = join(appData, 'ai.opencode.desktop', 'cli');
      checkedPaths.push(join(cliDir, '*', 'opencode-cli.exe'));
      const desktopCli = await findDesktopCliVersion(cliDir);
      if (desktopCli) {
        return {
          found: true,
          path: desktopCli,
          source: 'opencode-desktop-cli',
          label: 'OpenCode Desktop',
          checkedPaths,
        };
      }
    }

    if (localAppData) {
      const desktopResources = join(localAppData, 'Programs', 'ai.opencode.desktop', 'resources', 'opencode-cli.exe');
      checkedPaths.push(desktopResources);
      if (await isExistingFile(desktopResources)) {
        return {
          found: true,
          path: desktopResources,
          source: 'opencode-desktop-resources',
          label: 'OpenCode Desktop',
          checkedPaths,
        };
      }

      const legacyResources = join(localAppData, 'Programs', '@opencode-aidesktop', 'resources', 'opencode-cli.exe');
      checkedPaths.push(legacyResources);
      if (await isExistingFile(legacyResources)) {
        return {
          found: true,
          path: legacyResources,
          source: 'opencode-desktop-resources',
          label: 'OpenCode Desktop',
          checkedPaths,
        };
      }
    }
  }

  return { found: false, checkedPaths };
}

export function buildOpenCodeRunArgs(params: BuildOpenCodeArgsInput): { args: string[]; stdinText?: string } {
  const args = ['run', '--format', 'json'];
  const attachUrl = (params.attachUrl ?? '').trim();

  if (attachUrl) {
    if (params.majorVersion !== null && params.majorVersion >= 2) {
      args.push('--server', attachUrl);
    } else {
      args.push('--attach', attachUrl);
    }
  }

  if (params.model?.trim()) {
    args.push('--model', params.model.trim());
  }

  if (params.sessionId?.trim()) {
    args.push('--session', params.sessionId.trim());
  }

  if (params.screenshotPath?.trim()) {
    args.push('-f', params.screenshotPath.trim());
  }

  if (params.passPromptViaStdin) {
    return { args, stdinText: params.prompt };
  }

  args.push(params.prompt);
  return { args };
}

export function runCommand(
  command: string,
  args: string[],
  timeoutMs = 120000,
  stdinText?: string,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const useCmd = isWindowsBatchFile(command);
    const spawnCmd = useCmd ? process.env.ComSpec || 'cmd.exe' : command;
    const spawnArgs = useCmd
      ? ['/d', '/s', '/c', `"${[command, ...args].map(quoteWindowsCmdArg).join(' ')}"`]
      : args;

    const child = spawn(spawnCmd, spawnArgs, {
      windowsHide: true,
      windowsVerbatimArguments: useCmd,
      stdio: [stdinText !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        child.kill();
        reject(new Error(`OpenCode supero el tiempo limite (${timeoutMs / 1000}s).`));
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      if (!finished) {
        finished = true;
        reject(err);
      }
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (!finished) {
        finished = true;
        resolve({ code, stdout, stderr });
      }
    });

    if (stdinText !== undefined && child.stdin) {
      child.stdin.write(stdinText);
      child.stdin.end();
    }
  });
}

function buildCacheKey(configuredBinary?: string): string {
  return [
    (configuredBinary ?? '').trim(),
    process.env.PATH ?? '',
    process.env.APPDATA ?? '',
    process.env.LOCALAPPDATA ?? '',
  ].join('::');
}

export async function detectOpenCode(configuredBinary?: string): Promise<DetectedOpenCode> {
  const key = buildCacheKey(configuredBinary);
  if (openCodeCache && openCodeCache.key === key && Date.now() - openCodeCache.checkedAt < CACHE_TTL_MS) {
    const cached = openCodeCache.detected;
    if (!cached.resolved.found || (await isExistingFile(cached.resolved.path))) {
      return cached;
    }
  }

  const resolved = await resolveOpenCodeBinary(configuredBinary);
  if (!resolved.found) {
    const detected: DetectedOpenCode = {
      resolved,
      majorVersion: null,
    };
    openCodeCache = { key, checkedAt: Date.now(), detected };
    return detected;
  }

  try {
    const res = await runCommand(resolved.path, ['--version'], 5000);
    if (res.code === 0) {
      const versionRaw = res.stdout.trim() || res.stderr.trim();
      const detected: DetectedOpenCode = {
        resolved,
        versionRaw,
        versionDisplay: formatOpenCodeVersion(versionRaw),
        majorVersion: parseOpenCodeMajorVersion(versionRaw),
      };
      openCodeCache = { key, checkedAt: Date.now(), detected };
      return detected;
    }

    const detected: DetectedOpenCode = {
      resolved,
      majorVersion: null,
      probeError: res.stderr.trim() || `OpenCode devolvio codigo ${res.code} al consultar version.`,
    };
    openCodeCache = { key, checkedAt: Date.now(), detected };
    return detected;
  } catch (err) {
    const detected: DetectedOpenCode = {
      resolved,
      majorVersion: null,
      probeError: err instanceof Error ? err.message : String(err),
    };
    openCodeCache = { key, checkedAt: Date.now(), detected };
    return detected;
  }
}

function formatNotFoundMessage(checkedPaths: string[]): string {
  const list = checkedPaths.length > 0 ? checkedPaths.join(', ') : 'PATH';
  return `No se encontro OpenCode. Rutas revisadas: ${list}. Instala OpenCode Desktop o configura la ruta en Ajustes.`;
}

function parseOpenCodeJsonOutput(stdout: string): { text: string; sessionId?: string } {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const textChunks: string[] = [];
  let sessionId: string | undefined;

  for (const line of lines) {
    try {
      const event = JSON.parse(line) as {
        type?: string;
        sessionID?: string;
        sessionId?: string;
        part?: { type?: string; text?: string };
        text?: string;
        content?: string;
      };
      if (event.sessionID) sessionId = event.sessionID;
      if (event.sessionId) sessionId = event.sessionId;
      if (event.type === 'text' && event.part?.text) {
        textChunks.push(event.part.text);
      } else if (typeof event.text === 'string') {
        textChunks.push(event.text);
      } else if (typeof event.content === 'string') {
        textChunks.push(event.content);
      }
    } catch {
      // Ignore non-JSON lines if any
    }
  }

  return {
    text: textChunks.length > 0 ? textChunks.join('\n') : stdout,
    sessionId,
  };
}

export const opencodeProvider: AIProvider = {
  id: 'opencode',
  name: 'OpenCode',

  async checkHealth(config: AppConfig): Promise<ProviderHealth> {
    const detected = await detectOpenCode(config.opencode.binary);
    if (!detected.resolved.found) {
      return {
        id: 'opencode',
        name: 'OpenCode',
        available: false,
        detail: formatNotFoundMessage(detected.resolved.checkedPaths),
      };
    }

    if (detected.probeError) {
      return {
        id: 'opencode',
        name: 'OpenCode',
        available: false,
        detail: detected.probeError,
      };
    }

    const ver = detected.versionDisplay || 'disponible';
    const attachUrl = config.opencode.attachUrl.trim();
    const serverNote = attachUrl
      ? `, ${detected.majorVersion !== null && detected.majorVersion >= 2 ? 'server' : 'attach'} ${attachUrl}`
      : '';

    return {
      id: 'opencode',
      name: 'OpenCode',
      available: true,
      detail: `OpenCode ${ver} (${detected.resolved.label}${serverNote})`,
    };
  },

  async generatePlan(config: AppConfig, input: ChatTurnInput): Promise<PlanResponse> {
    const detected = await detectOpenCode(config.opencode.binary);
    if (!detected.resolved.found) {
      throw new Error(formatNotFoundMessage(detected.resolved.checkedPaths));
    }

    const prompt = buildObsPlannerPrompt(input);
    let tempFile: string | null = null;
    try {
      if (input.screenshot?.base64) {
        tempFile = await saveTempScreenshot(input.screenshot.base64);
      }

      const passViaStdin = isWindowsBatchFile(detected.resolved.path);
      const { args, stdinText } = buildOpenCodeRunArgs({
        majorVersion: detected.majorVersion,
        attachUrl: config.opencode.attachUrl,
        model: config.opencode.model,
        sessionId: input.sessionId,
        screenshotPath: tempFile,
        prompt,
        passPromptViaStdin: passViaStdin,
      });

      const res = await runCommand(detected.resolved.path, args, 120000, stdinText);
      if (res.code !== 0 && !res.stdout.trim()) {
        throw new Error(res.stderr.trim() || `OpenCode fallo con codigo ${res.code}`);
      }

      const parsed = parseOpenCodeJsonOutput(res.stdout);
      const plan = extractPlanFromText(parsed.text);
      return {
        ...plan,
        sessionId: parsed.sessionId ?? input.sessionId,
      };
    } finally {
      if (tempFile) {
        await unlink(tempFile).catch(() => undefined);
      }
    }
  },
};
