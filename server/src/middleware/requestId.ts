import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { logger } from '../lib/logger';

export function getRequestId(req: Request): string {
  if (!req.requestId) {
    req.requestId = randomUUID();
  }
  return req.requestId;
}

export const requestIdMiddleware: RequestHandler = (req, res, next) => {
  const requestId = randomUUID();
  const startedAt = process.hrtime.bigint();

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  res.on('finish', () => {
    const durationNs = Number(process.hrtime.bigint() - startedAt);
    const durationMs = Math.round((durationNs / 1_000_000) * 100) / 100;
    const sanitizedPath = req.originalUrl.split('?')[0] ?? req.path;

    logger.info('http_request', {
      requestId,
      method: req.method,
      path: sanitizedPath,
      statusCode: res.statusCode,
      durationMs,
    });
  });

  next();
};
