import { spawn } from 'node:child_process';
import { unlink } from 'node:fs/promises';
import type { AppConfig } from '../config.js';
import { saveTempScreenshot } from '../obs/screenshot.js';
import { buildObsPlannerPrompt, extractPlanFromText } from './prompt.js';
import type { AIProvider, ChatTurnInput, PlanResponse, ProviderHealth } from './types.js';

function runCommand(
  command: string,
  args: string[],
  timeoutMs = 120000,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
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

    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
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
  });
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
    const bin = config.opencode.binary || 'opencode';
    try {
      const res = await runCommand(bin, ['--version'], 5000);
      if (res.code === 0) {
        const ver = res.stdout.trim() || 'disponible';
        const mode = config.opencode.attachUrl ? `attach ${config.opencode.attachUrl}` : 'CLI local';
        return {
          id: 'opencode',
          name: 'OpenCode',
          available: true,
          detail: `OpenCode ${ver} (${mode})`,
        };
      }
      return {
        id: 'opencode',
        name: 'OpenCode',
        available: false,
        detail: res.stderr.trim() || 'OpenCode devolvio error al consultar version.',
      };
    } catch {
      return {
        id: 'opencode',
        name: 'OpenCode',
        available: false,
        detail: `No se encontro el binario "${bin}" en PATH.`,
      };
    }
  },

  async generatePlan(config: AppConfig, input: ChatTurnInput): Promise<PlanResponse> {
    const bin = config.opencode.binary || 'opencode';
    const prompt = buildObsPlannerPrompt(input);
    const args = ['run', '--format', 'json'];

    if (config.opencode.attachUrl) {
      args.push('--attach', config.opencode.attachUrl);
    }
    if (config.opencode.model) {
      args.push('--model', config.opencode.model);
    }
    if (input.sessionId) {
      args.push('--session', input.sessionId);
    }

    let tempFile: string | null = null;
    try {
      if (input.screenshot?.base64) {
        tempFile = await saveTempScreenshot(input.screenshot.base64);
        args.push('-f', tempFile);
      }
      args.push(prompt);

      const res = await runCommand(bin, args, 120000);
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
