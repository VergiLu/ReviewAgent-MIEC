import type { Request } from 'express';
import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import { sendFailure } from '../lib/http';

export interface RateLimiterOptions {
  windowMs?: number;
  limit?: number;
  message?: string;
  skip?: (req: Request) => boolean;
}

function buildRateLimiter(defaults: {
  windowMs: number;
  limit: number;
  message: string;
  options?: RateLimiterOptions;
}): RateLimitRequestHandler {
  const message = defaults.options?.message ?? defaults.message;

  return rateLimit({
    windowMs: defaults.options?.windowMs ?? defaults.windowMs,
    limit: defaults.options?.limit ?? defaults.limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(defaults.options?.skip ? { skip: defaults.options.skip } : {}),
    handler: (_req, res) => {
      sendFailure(res, 429, { code: 'RATE_LIMITED', message });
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
