import type {
  LlmCompletionOptions,
  LlmCompletionResult,
  LlmMessage,
  LlmProviderContract,
} from '@review-agent/shared';
import { LlmRequestError, LlmSchemaValidationError } from '../errors';
import { parseJsonContent } from '../json';

export interface OpenAiCompatibleLlmConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

/**
 * OpenAI-compatible Chat Completions provider (DeepSeek / Qwen / OpenAI).
 * Implements the frozen `LlmProviderContract` from `shared/contracts/services.ts`.
 */
export function createOpenAiCompatibleLlmProvider(
  config: OpenAiCompatibleLlmConfig,
): LlmProviderContract {
  const providerName = 'openai-compatible';
  const defaultModel = config.model;
  const timeoutMs = config.timeoutMs ?? 30_000;
  const fetchImpl = config.fetchImpl ?? fetch;
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;

  async function complete(
    messages: LlmMessage[],
    options: LlmCompletionOptions = {},
  ): Promise<LlmCompletionResult> {
    const model = options.model ?? defaultModel;
    const body: Record<string, unknown> = {
      model,
      messages,
      temperature: options.temperature ?? 0.2,
    };
    if (options.maxTokens !== undefined) {
      body.max_tokens = options.maxTokens;
    }
    if (options.responseFormat === 'json_object') {
      body.response_format = { type: 'json_object' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? timeoutMs);

    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new LlmRequestError(
          `LLM request failed with status ${response.status}`,
          response.status,
        );
      }

      const json = (await response.json()) as ChatCompletionResponse;
      const content = json.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || content.trim().length === 0) {
        throw new LlmRequestError('LLM returned an empty completion', 502);
      }

      const usage =
        json.usage &&
        typeof json.usage.prompt_tokens === 'number' &&
        typeof json.usage.completion_tokens === 'number' &&
        typeof json.usage.total_tokens === 'number'
          ? {
              promptTokens: json.usage.prompt_tokens,
              completionTokens: json.usage.completion_tokens,
              totalTokens: json.usage.total_tokens,
            }
          : undefined;

      return {
        content,
        model: json.model ?? model,
        ...(usage ? { usage } : {}),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function completeJson<T>(
    messages: LlmMessage[],
    validate: (raw: unknown) => T,
    options: LlmCompletionOptions = {},
  ): Promise<{ data: T; model: string; cached?: boolean }> {
    let currentMessages = [...messages];
    let lastError: unknown;

    // Contract §3.4: retry exactly once when JSON parsing/schema validation fails.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const completion = await complete(currentMessages, {
        ...options,
        responseFormat: 'json_object',
      });

      try {
        const parsed = parseJsonContent(completion.content);
        const data = validate(parsed);
        return { data, model: completion.model, cached: completion.cached };
      } catch (error) {
        lastError = error;
        currentMessages = [
          ...messages,
          { role: 'assistant', content: completion.content },
          {
            role: 'user',
            content:
              'Your previous reply was not valid JSON matching the required schema. Reply again with ONLY the corrected, valid JSON object.',
          },
        ];
      }
    }

    throw new LlmSchemaValidationError(
      'LLM JSON output failed schema validation after 2 attempts',
      { cause: lastError },
    );
  }

  return { providerName, defaultModel, complete, completeJson };
}
