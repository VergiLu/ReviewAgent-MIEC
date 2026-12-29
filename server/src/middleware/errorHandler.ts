import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { AppError, notFound } from '../lib/errors';
import { logger } from '../lib/logger';
import { sendError } from '../lib/response';
import { getRequestId } from './requestId';

interface BodyParserSyntaxError extends SyntaxError {
  status?: number;
  statusCode?: number;
  type?: string;
  body?: unknown;
}

function isMalformedJsonError(err: unknown): err is BodyParserSyntaxError {
  if (!(err instanceof SyntaxError)) {
    return false;
  }

  const candidate = err as BodyParserSyntaxError;
  return (
    (candidate.status === 400 || candidate.statusCode === 400) &&
    ('body' in candidate || candidate.type === 'entity.parse.failed')
  );
}

function isPayloadTooLargeError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }

  const candidate = err as { status?: unknown; statusCode?: unknown; type?: unknown };
  return (
    candidate.status === 413 ||
    candidate.statusCode === 413 ||
    candidate.type === 'entity.too.large'
  );
}

export const notFoundHandler: RequestHandler = (req, res, next) => {
  if (res.headersSent) {
    return;
  }

  next(notFound(`Route ${req.method} ${req.path} not found`));
};

export function createErrorHandler(demoMode: boolean = env.DEMO_MODE): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const requestId = getRequestId(req);

    if (err instanceof AppError) {
      const logMeta = {
        requestId,
        method: req.method,
        path: req.path,
        code: err.code,
        statusCode: err.statusCode,
      };
      if (err.statusCode >= 500) {
        logger.error('app_error', logMeta);
      } else {
        logger.warn('app_error', logMeta);
      }

      sendError(
        res,
        {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
        {
          statusCode: err.statusCode,
          requestId,
          demoMode,
        },
      );
      return;
    }

    if (err instanceof ZodError) {
      const issues = err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
        code: issue.code,
      }));

      logger.warn('zod_validation_error', {
        requestId,
        method: req.method,
        path: req.path,
        issueCount: issues.length,
      });

      sendError(
        res,
        {
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
          details: { issues },
        },
        {
          statusCode: 400,
          requestId,
          demoMode,
        },
      );
      return;
    }

    if (isMalformedJsonError(err)) {
      logger.warn('malformed_json_body', {
        requestId,
        method: req.method,
        path: req.path,
      });

      sendError(
        res,
        {
          code: 'VALIDATION_ERROR',
          message: 'Malformed JSON request body',
        },
        {
          statusCode: 400,
          requestId,
          demoMode,
        },
      );
      return;
    }

    if (isPayloadTooLargeError(err)) {
      logger.warn('payload_too_large', {
        requestId,
        method: req.method,
        path: req.path,
      });

      sendError(
        res,
        {
          code: 'FILE_TOO_LARGE',
          message: 'Request payload exceeds size limit',
        },
        {
          statusCode: 413,
          requestId,
          demoMode,
        },
      );
      return;
    }

    logger.error('unhandled_error', {
      requestId,
      method: req.method,
      path: req.path,
      errorName: err instanceof Error ? err.name : 'UnknownError',
    });

    sendError(
      res,
      {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
      {
        statusCode: 500,
        requestId,
        demoMode,
      },
    );
  };
}

export const errorHandler: ErrorRequestHandler = createErrorHandler();
