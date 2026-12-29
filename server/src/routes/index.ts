import { Router } from 'express';
import type { HealthService } from '../services/health.service';
import { createHealthRouter } from './health.routes';

export interface ApiV1RouterDependencies {
  healthService: HealthService;
}

export function createApiV1Router(deps: ApiV1RouterDependencies): Router {
  const router = Router();

  router.use('/health', createHealthRouter(deps.healthService));

  return router;
}
