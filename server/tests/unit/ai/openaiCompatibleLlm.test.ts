import type { LlmMessage } from '@review-agent/shared';
import { LlmRequestError, LlmSchemaValidationError } from '../../../src/ai/errors';
import { createOpenAiCompatibleLlmProvider } from '../../../src/ai/llm/openaiCompatible';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function completion(content: string): Response {
  return jsonResponse({ model: 'test-model', choices: [{ message: { content } }] });
}

function makeProvider(fetchImpl: typeof fetch) {
  return createOpenAiCompatibleLlmProvider({
    apiKey: 'test-key',
    baseUrl: 'https://llm.example.com/v1/',
    model: 'test-model',
    fetchImpl,
  });
}

const messages: LlmMessage[] = [{ role: 'user', content: 'hi' }];

function getCalls(fetchMock: jest.Mock): Array<[string, RequestInit]> {
  return fetchMock.mock.calls as unknown as Array<[string, RequestInit]>;
}

describe('openai-compatible LLM provider', () => {
  it('parses chat completion content and usage, and sends an OpenAI-compatible request', async () => {
    const fetchMock = jest.fn(async () =>
      jsonResponse({
        model: 'test-model-2026',
        choices: [{ message: { content: 'hello' } }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
    );
    const provider = makeProvider(fetchMock as unknown as typeof fetch);

    const result = await provider.complete(messages);

    expect(result).toEqual({
      content: 'hello',
      model: 'test-model-2026',
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    });
    const calls = getCalls(fetchMock);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('https://llm.example.com/v1/chat/completions');
    expect(calls[0][1].headers).toMatchObject({ Authorization: 'Bearer test-key' });
    expect(JSON.parse(String(calls[0][1].body))).toMatchObject({
      model: 'test-model',
      messages,
    });
  });

  it('throws LlmRequestError on non-2xx responses', async () => {
    const fetchMock = jest.fn(async () => jsonResponse({ error: 'boom' }, 500));
    const provider = makeProvider(fetchMock as unknown as typeof fetch);

    await expect(provider.complete(messages)).rejects.toBeInstanceOf(LlmRequestError);
  });

  it('retries exactly once when JSON validation fails, then succeeds', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(completion('{"topics":[]}'))
      .mockResolvedValueOnce(completion('{"topics":[{"name":"Normalization"}]}'));
    const provider = makeProvider(fetchMock as unknown as typeof fetch);

    const validate = (raw: unknown): { topics: Array<{ name: string }> } => {
      const parsed = raw as { topics?: Array<{ name?: unknown }> };
      if (!parsed || !Array.isArray(parsed.topics) || parsed.topics.length === 0) {
        throw new Error('topics must be non-empty');
      }
      return parsed as { topics: Array<{ name: string }> };
    };

    const result = await provider.completeJson(messages, validate, { promptVersion: 'topics:v1' });

    expect(result.data.topics).toHaveLength(1);
    const calls = getCalls(fetchMock);
    expect(calls).toHaveLength(2);
    expect(JSON.parse(String(calls[0][1].body))).toMatchObject({
      response_format: { type: 'json_object' },
    });
    // The retry includes the invalid assistant reply plus a corrective instruction.
    const secondMessages = JSON.parse(String(calls[1][1].body)).messages as Array<{
      role: string;
    }>;
    expect(secondMessages).toHaveLength(messages.length + 2);
  });

  it('throws LlmSchemaValidationError after two invalid JSON attempts', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(completion('not json at all'))
      .mockResolvedValueOnce(completion('still not json'));
    const provider = makeProvider(fetchMock as unknown as typeof fetch);

    await expect(
      provider.completeJson(messages, (raw) => raw, { promptVersion: 'topics:v1' }),
    ).rejects.toBeInstanceOf(LlmSchemaValidationError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('strips markdown code fences around JSON responses', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(completion('```json\n{"ok":true}\n```'));
    const provider = makeProvider(fetchMock as unknown as typeof fetch);

    const result = await provider.completeJson(messages, (raw) => raw as { ok: boolean });

    expect(result.data).toEqual({ ok: true });
  });
});
