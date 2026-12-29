import type { EmbeddingProviderContract, EmbeddingResult } from '@review-agent/shared';

const TOKEN_PATTERN = /[a-z0-9]+/g;

function hashToken(token: string): number {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function pseudoRandom(seed: number, index: number): number {
  let state = (seed + Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  state ^= state >>> 16;
  state = Math.imul(state, 0x7feb352d) >>> 0;
  state ^= state >>> 15;
  state = Math.imul(state, 0x846ca68b) >>> 0;
  state ^= state >>> 16;
  return (state / 0xffffffff) * 2 - 1;
}

/**
 * Deterministic bag-of-tokens embedding used by DEMO_MODE.
 * Texts sharing tokens get positively correlated vectors, so offline cosine retrieval
 * in DEMO_MODE produces sensible top-5 results without any embedding API.
 */
export function createDeterministicEmbedding(text: string, dimensions: number): number[] {
  const vector = new Array<number>(dimensions).fill(0);
  const tokens = text.toLowerCase().match(TOKEN_PATTERN) ?? [];

  for (const token of tokens) {
    const seed = hashToken(token);
    for (let i = 0; i < dimensions; i += 1) {
      vector[i] += pseudoRandom(seed, i);
    }
  }

  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) {
    return vector;
  }
  return vector.map((value) => value / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const av = a[i];
    const bv = b[i];
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface DemoEmbeddingProviderConfig {
  dimensions: number;
  model?: string;
}

export function createDemoEmbeddingProvider(
  config: DemoEmbeddingProviderConfig,
): EmbeddingProviderContract {
  const { dimensions } = config;
  const model = config.model ?? 'demo-deterministic-v1';

  async function embed(texts: string[]): Promise<EmbeddingResult> {
    return {
      embeddings: texts.map((text) => createDeterministicEmbedding(text, dimensions)),
      model,
      dimensions,
    };
  }

  return {
    providerName: 'demo-deterministic',
    model,
    dimensions,
    embed,
    embedOne: async (text: string) => createDeterministicEmbedding(text, dimensions),
  };
}
