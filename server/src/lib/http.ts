import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import type { ApiError, ApiErrorCode, ApiMeta, ApiResponse } from '@reviewagent/shared';

interface ResponseLocals {
  requestId?: string;
  demoMode?: boolean;
}

/** Error carrying a frozen `ApiErrorCode` and HTTP status for the unified envelope. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: unknown;

  constructor(status: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function buildMeta(res: Response): ApiMeta {
  const locals = res.locals as ResponseLocals;
  return {
    requestId: locals.requestId ?? `req_${randomBytes(8).toString('hex')}`,
    timestamp: new Date().toISOString(),
    demoMode: Boolean(locals.demoMode),
  };
}

export function requestIdMiddleware(_req: Request, res: Response, next: NextFunction): void {
  const requestId = `req_${randomBytes(8).toString('hex')}`;
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}

export function demoModeMiddleware(demoMode: boolean) {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.locals.demoMode = demoMode;
    next();
  };
}

export function sendSuccess<T>(res: Response, data: T, status = 200): void {
  const body: ApiResponse<T> = { data, error: null, meta: buildMeta(res) };
  res.status(status).json(body);
}

export function sendFailure(
  res: Response,
  status: number,
  error: Omit<ApiError, 'details'> & { details?: unknown },
  data: unknown = null,
): void {
  const body: ApiResponse<unknown> = { data, error, meta: buildMeta(res) };
  res.status(status).json(body);
}

export function notFoundHandler(req: Request, res: Response): void {
  sendFailure(res, 404, {
    code: 'NOT_FOUND',
    message: `Route not found: ${req.method} ${req.path}`,
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) {
    return;
  }

  if (err instanceof HttpError) {
    sendFailure(res, err.status, {
      code: err.code,
      message: err.message,
      details: err.details,
    });
    return;
  }

  if (err instanceof z.ZodError) {
    sendFailure(res, 400, {
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: err.flatten(),
    });
    return;
  }

  // Never leak stack traces, material text, or secrets to clients; log server-side only.
  console.error('[internal-error]', err instanceof Error ? (err.stack ?? err.message) : err);
  sendFailure(res, 500, { code: 'INTERNAL_ERROR', message: 'Internal server error' });
}
