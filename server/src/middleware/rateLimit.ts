import type { Request } from 'express';
import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import { env } from '../config/env';
import { sendError } from '../lib/response';
import { getRequestId } from './requestId';

export interface RateLimiterOptions {
  windowMs?: number;
  limit?: number;
  message?: string;
  demoMode?: boolean;
  skip?: (req: Request) => boolean;
}

function buildRateLimiter(defaults: {
  windowMs: number;
  limit: number;
  message: string;
  options?: RateLimiterOptions;
}): RateLimitRequestHandler {
  const demoMode = defaults.options?.demoMode ?? env.DEMO_MODE;
  const message = defaults.options?.message ?? defaults.message;

  return rateLimit({
    windowMs: defaults.options?.windowMs ?? defaults.windowMs,
    limit: defaults.options?.limit ?? defaults.limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(defaults.options?.skip ? { skip: defaults.options.skip } : {}),
    handler: (req, res) => {
      sendError(
        res,
        {
          code: 'RATE_LIMITED',
          message,
        },
        {
          statusCode: 429,
          requestId: getRequestId(req),
          demoMode,
        },
      );
    },
  });
}

export function createApiRateLimiter(options?: RateLimiterOptions): RateLimitRequestHandler {
  return buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    message: 'Too many API requests, please try again later',
    options,
  });
}

export function createAuthRateLimiter(options?: RateLimiterOptions): RateLimitRequestHandler {
  return buildRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    message: 'Too many authentication attempts, please try again later',
    options,
  });
}

export function createLlmRateLimiter(options?: RateLimiterOptions): RateLimitRequestHandler {
  return buildRateLimiter({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    message: 'Hourly AI usage quota exceeded, please try again later',
    options,
  });
}
