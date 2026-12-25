import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { demoModeMiddleware, errorHandler, notFoundHandler, requestIdMiddleware } from './lib/http';
import { createHealthRouter } from './routes/health';

export interface AppDependencies {
  demoMode: boolean;
  checkDatabase: () => Promise<boolean>;
  corsOrigin?: string;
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

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
