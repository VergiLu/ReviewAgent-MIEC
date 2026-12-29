import type { PrismaClient } from '@prisma/client';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { DemoFixtures } from './ai/fixtures';
import { createRequireAuth, getAuthUserId } from './middleware/auth';
import { createCoursesRouter } from './routes/courses';
import { createAuthRouter } from './routes/auth';
import type { AuthService } from './services/auth';
import {
  asyncHandler,
  sendSuccess,
  demoModeMiddleware,
  errorHandler,
  notFoundHandler,
  requestIdMiddleware,
} from './lib/http';
import { createApiRateLimiter } from './middleware/rateLimit';
import { createHealthRouter } from './routes/health';
import { createJobsRouter } from './routes/jobs';
import { createMaterialsRouter } from './routes/materials';
import { createTopicsRouter } from './routes/topics';
import type { JobWorker } from './services/jobWorker';

/** Runtime services injected by `index.ts` (or by tests) for all authenticated routes. */
export interface AppServices {
  prisma: PrismaClient;
  worker: JobWorker;
  uploadsDir: string;
  auth: AuthService;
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
  const origins = deps.corsOrigin?.split(',').map((origin) => origin.trim()) ?? [];
  app.use(
    cors({ origin: origins.includes('*') ? '*' : origins, exposedHeaders: ['X-Request-Id'] }),
  );
  app.use(requestIdMiddleware);
  app.use(demoModeMiddleware(deps.demoMode));
  app.use('/api/v1', createApiRateLimiter());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/v1/health', createHealthRouter(deps));

  if (deps.services) {
    const { prisma, worker, uploadsDir, auth, fixtures } = deps.services;
    const authenticate = createRequireAuth(auth);
    app.use('/api/v1/courses', createCoursesRouter(prisma, uploadsDir, authenticate));
    app.use('/api/v1/auth', createAuthRouter(auth, authenticate));
    app.get(
      '/api/v1/me',
      authenticate,
      asyncHandler(async (req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        sendSuccess(res, await auth.me(getAuthUserId(req)));
      }),
    );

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
