import type { EmbeddingProviderContract } from '@review-agent/shared';
import { LlmUnavailableError } from '../errors';
import { createDemoEmbeddingProvider } from './demo';
import { createOpenAiCompatibleEmbeddingProvider } from './openaiCompatible';

export interface CreateEmbeddingProviderConfig {
  demoMode: boolean;
  apiKey?: string;
  baseUrl: string;
  model: string;
  dimensions: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export function createEmbeddingProvider(
  config: CreateEmbeddingProviderConfig,
): EmbeddingProviderContract {
  if (config.demoMode) {
    return createDemoEmbeddingProvider({ dimensions: config.dimensions });
  }

  if (!config.apiKey) {
    throw new LlmUnavailableError(
      'EMBEDDING_API_KEY (or LLM_API_KEY fallback) is not configured and DEMO_MODE is disabled',
    );
  }

  return createOpenAiCompatibleEmbeddingProvider({
    apiKey: config.apiKey,
    baseUrl: config.baseUrl,
    model: config.model,
    dimensions: config.dimensions,
    timeoutMs: config.timeoutMs,
    fetchImpl: config.fetchImpl,
  });
}

export {
  createDemoEmbeddingProvider,
  createDeterministicEmbedding,
  cosineSimilarity,
} from './demo';
export { createOpenAiCompatibleEmbeddingProvider } from './openaiCompatible';
