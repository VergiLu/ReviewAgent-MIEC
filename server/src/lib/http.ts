import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { logger } from './logger';
import { z } from 'zod';
import type { ApiError, ApiErrorCode, ApiMeta, ApiResponse } from '@review-agent/shared';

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

/** Express 4 does not forward rejected promises to the error handler; this wrapper does. */
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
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

  if ((err as { type?: string } | null)?.type === 'entity.too.large') {
    sendFailure(res, 413, { code: 'FILE_TOO_LARGE', message: 'Request body too large' });
    return;
  }

  const multerLike = err as { name?: string; code?: string } | null;
  if (multerLike?.name === 'MulterError') {
    if (multerLike.code === 'LIMIT_FILE_SIZE') {
      sendFailure(res, 413, {
        code: 'FILE_TOO_LARGE',
        message: 'PDF file must be 20 MB or smaller',
      });
      return;
    }
    sendFailure(res, 400, {
      code: 'VALIDATION_ERROR',
      message: 'Invalid multipart upload',
      details: { multerCode: multerLike.code },
    });
    return;
  }

  const bodyParserLike = err as { type?: string } | null;
  if (bodyParserLike?.type === 'entity.parse.failed') {
    sendFailure(res, 400, { code: 'VALIDATION_ERROR', message: 'Request body must be valid JSON' });
    return;
  }

  logger.error('unhandled_error', {
    requestId: res.locals.requestId,
    errorName: err instanceof Error ? err.name : 'UnknownError',
  });
  sendFailure(res, 500, { code: 'INTERNAL_ERROR', message: 'Internal server error' });
}
