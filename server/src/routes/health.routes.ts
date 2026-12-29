import { Router } from 'express';
import { sendSuccess } from '../lib/response';
import { getRequestId } from '../middleware/requestId';
import type { HealthService } from '../services/health.service';

export function createHealthRouter(healthService: HealthService): Router {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const health = await healthService.checkHealth();
      const statusCode = health.db === 'up' ? 200 : 503;

      sendSuccess(res, health, {
        statusCode,
        requestId: getRequestId(req),
        demoMode: health.demoMode,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
