import type { EmbeddingProviderContract, EmbeddingResult } from '@review-agent/shared';
import { LlmRequestError } from '../errors';

export interface OpenAiCompatibleEmbeddingConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Vector dimension enforced on both chunk ingestion and query retrieval. */
  dimensions: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface EmbeddingsResponse {
  model?: string;
  data?: Array<{ index?: number; embedding?: number[] }>;
}

/**
 * OpenAI-compatible Embeddings provider (Qwen DashScope / OpenAI).
 * Kept independent from the chat LLM because DeepSeek exposes no embeddings endpoint (FIX-5).
 */
export function createOpenAiCompatibleEmbeddingProvider(
  config: OpenAiCompatibleEmbeddingConfig,
): EmbeddingProviderContract {
  const providerName = 'openai-compatible-embeddings';
  const { apiKey, baseUrl, model, dimensions } = config;
  const timeoutMs = config.timeoutMs ?? 30_000;
  const fetchImpl = config.fetchImpl ?? fetch;
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/embeddings`;

  async function embed(texts: string[]): Promise<EmbeddingResult> {
    if (texts.length === 0) {
      return { embeddings: [], model, dimensions };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({ model, input: texts, dimensions }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new LlmRequestError(
          `Embedding request failed with status ${response.status}`,
          response.status,
        );
      }

      const json = (await response.json()) as EmbeddingsResponse;
      const entries = [...(json.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

      if (entries.length !== texts.length) {
        throw new LlmRequestError(
          `Embedding response count mismatch: expected ${texts.length}, got ${entries.length}`,
          502,
        );
      }

      const embeddings = entries.map((entry) => {
        const vector = entry.embedding;
        if (!Array.isArray(vector) || vector.length !== dimensions) {
          throw new LlmRequestError(
            `Embedding dimension mismatch: expected ${dimensions}, got ${Array.isArray(vector) ? vector.length : 0}`,
            502,
          );
        }
        return vector;
      });

      return { embeddings, model: json.model ?? model, dimensions };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    providerName,
    model,
    dimensions,
    embed,
    embedOne: async (text: string) => {
      const result = await embed([text]);
      return result.embeddings[0];
    },
  };
}
