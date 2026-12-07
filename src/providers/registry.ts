import type { AppConfig, ProviderId } from '../config.js';
import { antigravityProvider } from './antigravity.js';
import { openaiCompatProvider } from './openai-compat.js';
import { opencodeProvider } from './opencode.js';
import type { AIProvider, ProviderHealth } from './types.js';

const PROVIDERS: Record<ProviderId, AIProvider> = {
  opencode: opencodeProvider,
  antigravity: antigravityProvider,
  'openai-compat': openaiCompatProvider,
};

export function getProvider(id: ProviderId): AIProvider {
  return PROVIDERS[id] ?? opencodeProvider;
}

export async function getAllProvidersHealth(config: AppConfig): Promise<ProviderHealth[]> {
  return Promise.all([
    opencodeProvider.checkHealth(config),
    antigravityProvider.checkHealth(config),
    openaiCompatProvider.checkHealth(config),
  ]);
}
