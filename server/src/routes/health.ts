import { Router } from 'express';
import { sendFailure, sendSuccess } from '../lib/http';

export interface HealthDependencies {
  demoMode: boolean;
  checkDatabase: () => Promise<boolean>;
}

/**
 * GET /api/v1/health
 * 200 `{ status: "ok", db: "up", demoMode }` when the database responds,
 * 503 `{ status: "degraded", db: "down", demoMode }` otherwise.
 */
export function createHealthRouter(deps: HealthDependencies): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    let dbUp = false;
    try {
      dbUp = await deps.checkDatabase();
    } catch {
      dbUp = false;
    }

    const data = {
      status: dbUp ? ('ok' as const) : ('degraded' as const),
      db: dbUp ? ('up' as const) : ('down' as const),
      demoMode: deps.demoMode,
    };

    if (dbUp) {
      sendSuccess(res, data, 200);
      return;
    }

    sendFailure(res, 503, { code: 'INTERNAL_ERROR', message: 'Database is unavailable' }, data);
  });

  return router;
}
