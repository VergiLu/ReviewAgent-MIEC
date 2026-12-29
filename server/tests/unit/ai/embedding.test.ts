import {
  cosineSimilarity,
  createDemoEmbeddingProvider,
  createDeterministicEmbedding,
} from '../../../src/ai/embedding/demo';
import { createOpenAiCompatibleEmbeddingProvider } from '../../../src/ai/embedding/openaiCompatible';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('DEMO_MODE deterministic embeddings', () => {
  it('is deterministic, has the requested dimension, and is unit-normalized', () => {
    const first = createDeterministicEmbedding('database normalization', 64);
    const second = createDeterministicEmbedding('database normalization', 64);

    expect(first).toEqual(second);
    expect(first).toHaveLength(64);
    const norm = Math.sqrt(first.reduce((sum, value) => sum + value * value, 0));
    expect(norm).toBeCloseTo(1, 6);
  });

  it('ranks related text closer than unrelated text via cosine similarity', () => {
    const query = createDeterministicEmbedding('transaction ACID isolation', 64);
    const related = createDeterministicEmbedding('Transaction isolation and ACID guarantees', 64);
    const unrelated = createDeterministicEmbedding('paging page replacement algorithm', 64);

    expect(cosineSimilarity(query, related)).toBeGreaterThan(cosineSimilarity(query, unrelated));
  });

  it('exposes the EmbeddingProviderContract shape', async () => {
    const provider = createDemoEmbeddingProvider({ dimensions: 32 });

    const result = await provider.embed(['a', 'b']);
    expect(result.dimensions).toBe(32);
    expect(result.embeddings).toHaveLength(2);
    expect(await provider.embedOne('a')).toHaveLength(32);
    expect(await provider.embed([])).toEqual({
      embeddings: [],
      model: provider.model,
      dimensions: 32,
    });
  });
});

describe('openai-compatible embedding provider', () => {
  it('sends model, input and dimensions, and parses vectors in index order', async () => {
    const fetchMock = jest.fn(async () =>
      jsonResponse({
        model: 'text-embedding-v3',
        data: [
          { index: 1, embedding: [0.4, 0.5, 0.6] },
          { index: 0, embedding: [0.1, 0.2, 0.3] },
        ],
      }),
    );
    const provider = createOpenAiCompatibleEmbeddingProvider({
      apiKey: 'embedding-key',
      baseUrl: 'https://emb.example.com/v1',
      model: 'text-embedding-v3',
      dimensions: 3,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const result = await provider.embed(['first', 'second']);

    expect(result).toEqual({
      embeddings: [
        [0.1, 0.2, 0.3],
        [0.4, 0.5, 0.6],
      ],
      model: 'text-embedding-v3',
      dimensions: 3,
    });
    const calls = fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
    expect(calls[0][0]).toBe('https://emb.example.com/v1/embeddings');
    expect(JSON.parse(String(calls[0][1].body))).toEqual({
      model: 'text-embedding-v3',
      input: ['first', 'second'],
      dimensions: 3,
    });
  });

  it('throws when a returned vector does not match EMBEDDING_DIMENSIONS', async () => {
    const fetchMock = jest.fn(async () =>
      jsonResponse({ data: [{ index: 0, embedding: [0.1, 0.2] }] }),
    );
    const provider = createOpenAiCompatibleEmbeddingProvider({
      apiKey: 'embedding-key',
      baseUrl: 'https://emb.example.com/v1',
      model: 'text-embedding-v3',
      dimensions: 3,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await expect(provider.embedOne('hello')).rejects.toThrow(/dimension mismatch/i);
  });
});
