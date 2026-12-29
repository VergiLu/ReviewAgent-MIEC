import type { EmbeddingProviderContract, LlmProviderContract } from '@review-agent/shared';
import type { Env } from '../config/env';
import { createEmbeddingProvider } from './embedding';
import { loadDemoFixtures, type DemoFixtures } from './fixtures';
import { createLlmProvider } from './llm';

export type AiEnv = Pick<
  Env,
  | 'DEMO_MODE'
  | 'LLM_API_KEY'
  | 'LLM_BASE_URL'
  | 'LLM_MODEL'
  | 'LLM_TIMEOUT_MS'
  | 'EMBEDDING_API_KEY'
  | 'EMBEDDING_BASE_URL'
  | 'EMBEDDING_MODEL'
  | 'EMBEDDING_DIMENSIONS'
  | 'EMBEDDING_TIMEOUT_MS'
  | 'DEMO_FIXTURES_PATH'
>;

export interface AiProviders {
  llm: LlmProviderContract;
  embedding: EmbeddingProviderContract;
  demoMode: boolean;
}

export interface CreateAiProvidersOptions {
  fixtures?: DemoFixtures;
  fetchImpl?: typeof fetch;
}

/**
 * Builds the decoupled Chat LLM + Embedding providers for the current environment.
 * In DEMO_MODE both providers are offline (fixtures + deterministic embeddings) and
 * never require API keys. In normal mode EMBEDDING_API_KEY falls back to LLM_API_KEY
 * per contract §6.2.
 */
export function createAiProviders(env: AiEnv, options: CreateAiProvidersOptions = {}): AiProviders {
  const fixtures = env.DEMO_MODE
    ? (options.fixtures ?? loadDemoFixtures(env.DEMO_FIXTURES_PATH))
    : options.fixtures;

  const llm = createLlmProvider({
    demoMode: env.DEMO_MODE,
    apiKey: env.LLM_API_KEY,
    baseUrl: env.LLM_BASE_URL,
    model: env.LLM_MODEL,
    timeoutMs: env.LLM_TIMEOUT_MS,
    fixtures,
    fetchImpl: options.fetchImpl,
  });

  const embedding = createEmbeddingProvider({
    demoMode: env.DEMO_MODE,
    apiKey: env.EMBEDDING_API_KEY ?? env.LLM_API_KEY,
    baseUrl: env.EMBEDDING_BASE_URL,
    model: env.EMBEDDING_MODEL,
    dimensions: env.EMBEDDING_DIMENSIONS,
    timeoutMs: env.EMBEDDING_TIMEOUT_MS,
    fetchImpl: options.fetchImpl,
  });

  return { llm, embedding, demoMode: env.DEMO_MODE };
}

export * from './errors';
export * from './fixtures';
export { createLlmProvider, createDemoLlmProvider, createOpenAiCompatibleLlmProvider } from './llm';
export {
  createEmbeddingProvider,
  createDemoEmbeddingProvider,
  createDeterministicEmbedding,
  cosineSimilarity,
  createOpenAiCompatibleEmbeddingProvider,
} from './embedding';
