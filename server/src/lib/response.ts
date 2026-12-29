import type { Response } from 'express';
import type { ApiError, ApiMeta, ApiResponse } from '@review-agent/shared';

export function buildMeta(requestId: string, demoMode: boolean): ApiMeta {
  return {
    requestId,
    timestamp: new Date().toISOString(),
    demoMode,
  };
}

export interface SendSuccessOptions {
  statusCode?: number;
  requestId: string;
  demoMode: boolean;
}

export function sendSuccess<T>(res: Response, data: T, options: SendSuccessOptions): void {
  const payload: ApiResponse<T> = {
    data,
    error: null,
    meta: buildMeta(options.requestId, options.demoMode),
  };

  res.status(options.statusCode ?? 200).json(payload);
}

export interface SendErrorOptions {
  statusCode: number;
  requestId: string;
  demoMode: boolean;
  data?: unknown;
}

export function sendError(res: Response, error: ApiError, options: SendErrorOptions): void {
  const payload: ApiResponse<unknown> = {
    data: options.data ?? null,
    error,
    meta: buildMeta(options.requestId, options.demoMode),
  };

  res.status(options.statusCode).json(payload);
}
