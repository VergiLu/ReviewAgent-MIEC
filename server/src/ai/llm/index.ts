import type { LlmProviderContract } from '@review-agent/shared';
import { LlmUnavailableError } from '../errors';
import { loadDemoFixtures, type DemoFixtures } from '../fixtures';
import { createDemoLlmProvider } from './demo';
import { createOpenAiCompatibleLlmProvider } from './openaiCompatible';

export interface CreateLlmProviderConfig {
  demoMode: boolean;
  apiKey?: string;
  baseUrl: string;
  model: string;
  timeoutMs?: number;
  fixtures?: DemoFixtures;
  fetchImpl?: typeof fetch;
}

export function createLlmProvider(config: CreateLlmProviderConfig): LlmProviderContract {
  if (config.demoMode) {
    return createDemoLlmProvider({ fixtures: config.fixtures ?? loadDemoFixtures() });
  }

  if (!config.apiKey) {
    throw new LlmUnavailableError('LLM_API_KEY is not configured and DEMO_MODE is disabled');
  }

  return createOpenAiCompatibleLlmProvider({
    apiKey: config.apiKey,
    baseUrl: config.baseUrl,
    model: config.model,
    timeoutMs: config.timeoutMs,
    fetchImpl: config.fetchImpl,
  });
}

export { createOpenAiCompatibleLlmProvider } from './openaiCompatible';
export { createDemoLlmProvider } from './demo';
