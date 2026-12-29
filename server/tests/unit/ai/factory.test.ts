import { createAiProviders, type AiEnv } from '../../../src/ai';
import { LlmUnavailableError } from '../../../src/ai/errors';

const baseEnv: AiEnv = {
  DEMO_MODE: true,
  LLM_API_KEY: undefined,
  LLM_BASE_URL: 'https://api.deepseek.com/v1',
  LLM_MODEL: 'deepseek-chat',
  LLM_TIMEOUT_MS: 30000,
  EMBEDDING_API_KEY: undefined,
  EMBEDDING_BASE_URL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  EMBEDDING_MODEL: 'text-embedding-v3',
  EMBEDDING_DIMENSIONS: 64,
  EMBEDDING_TIMEOUT_MS: 30000,
  DEMO_FIXTURES_PATH: undefined,
};

describe('createAiProviders', () => {
  it('returns offline demo providers in DEMO_MODE without requiring any API keys', async () => {
    const providers = createAiProviders(baseEnv);

    expect(providers.demoMode).toBe(true);
    expect(providers.llm.providerName).toBe('demo-fixtures');
    expect(providers.embedding.providerName).toBe('demo-deterministic');
    expect(await providers.embedding.embedOne('database')).toHaveLength(64);
  });

  it('throws LlmUnavailableError when DEMO_MODE is off and LLM_API_KEY is missing', () => {
    expect(() => createAiProviders({ ...baseEnv, DEMO_MODE: false })).toThrow(LlmUnavailableError);
  });

  it('uses independent chat and embedding providers in live mode, falling back EMBEDDING_API_KEY to LLM_API_KEY', () => {
    const providers = createAiProviders({
      ...baseEnv,
      DEMO_MODE: false,
      LLM_API_KEY: 'sk-chat-key',
      EMBEDDING_API_KEY: undefined,
    });

    expect(providers.llm.providerName).toBe('openai-compatible');
    expect(providers.embedding.providerName).toBe('openai-compatible-embeddings');
    expect(providers.llm.defaultModel).toBe('deepseek-chat');
    expect(providers.embedding.model).toBe('text-embedding-v3');
  });
});
