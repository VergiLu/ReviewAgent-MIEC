import { createApiResponseSchema, type ApiErrorCode } from '@review-agent/shared';
import { z } from 'zod';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  signal?: AbortSignal;
} & ({ body?: unknown; formData?: never } | { formData: FormData; body?: never });

const envelope = createApiResponseSchema(z.unknown());

export function transport(baseUrl: string, fetcher: typeof fetch) {
  return async function send<T>(
    path: string,
    schema: z.ZodType<T>,
    options: RequestOptions = {},
    accessToken?: string,
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    // Leave Content-Type to fetch for multipart bodies, including a retry after token rotation.
    let body: BodyInit | undefined = options.formData;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, options.formData ? 90_000 : 15_000);
    const { signal } = options;
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort);

    try {
      const response = await fetcher(baseUrl + path, {
        method: options.method ?? 'GET',
        body,
        headers,
        signal: controller.signal,
      });
      const { status } = response;
      let data: unknown;
      if (status !== 204) {
        const parsed = envelope.safeParse(await response.json().catch(() => null));
        const error = parsed.success ? parsed.data.error : null;
        if (!response.ok || !parsed.success || error) {
          throw new ApiError(
            status,
            error?.code ?? (status === 401 ? 'UNAUTHORIZED' : 'INTERNAL_ERROR'),
            error?.message ?? `Unexpected server response (HTTP ${status})`,
          );
        }
        data = parsed.data.data;
      }
      const result = schema.safeParse(data);
      if (!result.success) throw new ApiError(status, 'INTERNAL_ERROR', 'Invalid response data');
      return result.data;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(0, 'INTERNAL_ERROR', 'Network request failed');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  };
}
