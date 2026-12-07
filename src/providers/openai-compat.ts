import type { AppConfig } from '../config.js';
import { buildObsPlannerPrompt, extractPlanFromText } from './prompt.js';
import type { AIProvider, ChatTurnInput, PlanResponse, ProviderHealth } from './types.js';

export const openaiCompatProvider: AIProvider = {
  id: 'openai-compat',
  name: 'OpenAI-Compatible / Ollama',

  async checkHealth(config: AppConfig): Promise<ProviderHealth> {
    const baseUrl = config.openaiCompat.baseUrl.trim();
    const model = config.openaiCompat.model.trim();
    if (!baseUrl || !model) {
      return {
        id: 'openai-compat',
        name: 'OpenAI-Compatible / Ollama',
        available: false,
        detail: 'Configura baseUrl y model en Ajustes (ej. Ollama en http://127.0.0.1:11434/v1).',
      };
    }

    try {
      const headers: Record<string, string> = {};
      if (config.openaiCompat.apiKey) {
        headers.Authorization = `Bearer ${config.openaiCompat.apiKey}`;
      }
      const res = await fetch(`${baseUrl}/models`, {
        headers,
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        return {
          id: 'openai-compat',
          name: 'OpenAI-Compatible / Ollama',
          available: true,
          detail: `Conectado a ${baseUrl} (modelo: ${model})`,
        };
      }
      return {
        id: 'openai-compat',
        name: 'OpenAI-Compatible / Ollama',
        available: true,
        detail: `Endpoint ${baseUrl} configurado (modelo: ${model}, /models HTTP ${res.status})`,
      };
    } catch {
      return {
        id: 'openai-compat',
        name: 'OpenAI-Compatible / Ollama',
        available: false,
        detail: `No responde ${baseUrl}. Inicia Ollama/LM Studio o revisa la URL.`,
      };
    }
  },

  async generatePlan(config: AppConfig, input: ChatTurnInput): Promise<PlanResponse> {
    const baseUrl = config.openaiCompat.baseUrl.trim();
    const model = config.openaiCompat.model.trim();
    if (!baseUrl || !model) {
      throw new Error('Configura baseUrl y model para OpenAI-Compatible / Ollama en Ajustes.');
    }

    const promptText = buildObsPlannerPrompt(input);
    const userContent: Array<Record<string, unknown>> = [{ type: 'text', text: promptText }];
    if (input.screenshot?.dataUrl) {
      userContent.push({
        type: 'image_url',
        image_url: { url: input.screenshot.dataUrl },
      });
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.openaiCompat.apiKey) {
      headers.Authorization = `Bearer ${config.openaiCompat.apiKey}`;
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content: 'Devuelve siempre JSON valido con { "message": string, "actions": ObsAction[] }.',
          },
          {
            role: 'user',
            content: input.screenshot?.dataUrl ? userContent : promptText,
          },
        ],
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`El endpoint ${baseUrl} devolvio HTTP ${res.status}: ${body || res.statusText}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content ?? '';
    return extractPlanFromText(text);
  },
};
