import type { AppConfig, ProviderId } from '../config.js';
import type { ObsAction } from '../obs/actions.js';
import type { ObsInventory } from '../obs/inventory.js';

export interface ChatTurnInput {
  prompt: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  inventory: ObsInventory | null;
  screenshot?: {
    sourceName: string;
    dataUrl: string;
    base64: string;
  } | null;
  sessionId?: string;
}

export interface PlanResponse {
  message: string;
  actions: ObsAction[];
  sessionId?: string;
  raw?: string;
}

export interface ProviderHealth {
  id: ProviderId;
  name: string;
  available: boolean;
  detail: string;
}

export interface AIProvider {
  readonly id: ProviderId;
  readonly name: string;
  checkHealth(config: AppConfig): Promise<ProviderHealth>;
  generatePlan(config: AppConfig, input: ChatTurnInput): Promise<PlanResponse>;
}
