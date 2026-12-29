import type { PrismaClient } from '@prisma/client';
import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { DemoFixtures } from './ai/fixtures';
import { demoModeMiddleware, errorHandler, notFoundHandler, requestIdMiddleware } from './lib/http';
import { createHealthRouter } from './routes/health';
import { createJobsRouter } from './routes/jobs';
import { createMaterialsRouter } from './routes/materials';
import { createTopicsRouter } from './routes/topics';
import type { JobWorker } from './services/jobWorker';

/** Runtime services injected by `index.ts` (or by tests) for the C-owned content routes. */
export interface AppServices {
  prisma: PrismaClient;
  worker: JobWorker;
  uploadsDir: string;
  authenticate: RequestHandler;
  fixtures?: DemoFixtures;
}

export interface AppDependencies {
  demoMode: boolean;
  checkDatabase: () => Promise<boolean>;
  corsOrigin?: string;
  services?: AppServices;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: deps.corsOrigin ?? '*' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(requestIdMiddleware);
  app.use(demoModeMiddleware(deps.demoMode));

  app.use('/api/v1/health', createHealthRouter(deps));

  if (deps.services) {
    const { prisma, worker, uploadsDir, authenticate, fixtures } = deps.services;

    app.use(
      '/api/v1/courses/:id/materials',
      createMaterialsRouter({ prisma, worker, uploadsDir, authenticate }),
    );
    app.use('/api/v1/jobs', createJobsRouter({ prisma, worker, authenticate }));
    app.use(
      '/api/v1/courses/:id/topics',
      createTopicsRouter({
        prisma,
        authenticate,
        worker,
        demoMode: deps.demoMode,
        fixtures,
      }),
    );
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
