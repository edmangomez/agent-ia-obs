import type { AppConfig } from '../config.js';
import { buildObsPlannerPrompt } from './prompt.js';
import type { AIProvider, ChatTurnInput, PlanResponse, ProviderHealth } from './types.js';

export const antigravityProvider: AIProvider = {
  id: 'antigravity',
  name: 'Antigravity',

  async checkHealth(config: AppConfig): Promise<ProviderHealth> {
    const hasAddress = Boolean(config.antigravity.lsAddress);
    const hasToken = Boolean(config.antigravity.csrfToken);

    if (hasAddress && hasToken) {
      return {
        id: 'antigravity',
        name: 'Antigravity',
        available: true,
        detail: `ConversationService en ${config.antigravity.lsAddress} + servidor MCP listo.`,
      };
    }

    return {
      id: 'antigravity',
      name: 'Antigravity',
      available: false,
      detail:
        'Para controlar OBS desde Antigravity usa el servidor MCP (antigravity-mcp.example.json). Para enviar prompts desde el dock configura lsAddress y csrfToken.',
    };
  },

  async generatePlan(config: AppConfig, input: ChatTurnInput): Promise<PlanResponse> {
    const lsAddress = config.antigravity.lsAddress.trim();
    const csrfToken = config.antigravity.csrfToken.trim();

    if (!lsAddress || !csrfToken) {
      throw new Error(
        'Falta lsAddress o csrfToken de Antigravity. Configuralos en Ajustes o conecta Antigravity directamente al servidor MCP del proyecto.',
      );
    }

    const promptText = buildObsPlannerPrompt(input);
    const url = `http://${lsAddress}/product.v1.ConversationService/CreateConversation`;

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': csrfToken,
      },
      body: JSON.stringify({
        title: `Agent IA OBS: ${input.prompt.slice(0, 48)}`,
        model: config.antigravity.model || 'flash',
        tags: ['agent-ia-obs'],
        prompt: [{ text: promptText }],
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Antigravity ConversationService respondio HTTP ${res.status}: ${body || res.statusText}`);
    }

    const data = (await res.json()) as { conversation?: { id?: string } };
    const convId = data.conversation?.id;

    return {
      message: convId
        ? `Conversacion enviada a Antigravity (ID: ${convId}). Si tienes el servidor MCP de OBS conectado en Antigravity, el agente ejecutara los cambios directamente sobre OBS.`
        : 'Peticion enviada a Antigravity ConversationService.',
      actions: [],
      sessionId: convId,
    };
  },
};
