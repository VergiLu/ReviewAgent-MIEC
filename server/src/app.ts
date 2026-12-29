import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler';
import { createApiRateLimiter } from './middleware/rateLimit';
import { requestIdMiddleware } from './middleware/requestId';
import { type HealthRepository, PrismaHealthRepository } from './repositories/health.repository';
import { createApiV1Router } from './routes';
import { HealthService } from './services/health.service';

export interface CreateAppOptions {
  healthRepository?: HealthRepository;
  healthService?: HealthService;
  demoMode?: boolean;
  corsOrigins?: string[];
  enableRateLimit?: boolean;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const demoMode = options.demoMode ?? env.DEMO_MODE;
  const allowedOrigins = new Set(options.corsOrigins ?? env.CORS_ORIGINS);
  const enableRateLimit = options.enableRateLimit ?? true;

  const healthRepository = options.healthRepository ?? new PrismaHealthRepository();
  const healthService = options.healthService ?? new HealthService(healthRepository, { demoMode });

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
      credentials: true,
    }),
  );

  app.use(requestIdMiddleware);
  app.use(express.json({ limit: '1mb' }));

  if (enableRateLimit) {
    app.use('/api/v1', createApiRateLimiter({ demoMode }));
  }

  app.use('/api/v1', createApiV1Router({ healthService }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(demoMode));

  return app;
}
