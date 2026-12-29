import { Router, type RequestHandler } from 'express';
import {
  loginRequestSchema,
  logoutRequestSchema,
  refreshRequestSchema,
  registerRequestSchema,
} from '@review-agent/shared';
import { asyncHandler, sendSuccess } from '../lib/http';
import { getSession } from '../middleware/auth';
import { createAuthRateLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import type { AuthService } from '../services/auth';

export function createAuthRouter(auth: AuthService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  router.post(
    '/register',
    createAuthRateLimiter(),
    validate({ body: registerRequestSchema }),
    asyncHandler(async (req, res) => sendSuccess(res, await auth.register(req.body), 201)),
  );
  router.post(
    '/login',
    createAuthRateLimiter(),
    validate({ body: loginRequestSchema }),
    asyncHandler(async (req, res) => sendSuccess(res, await auth.login(req.body))),
  );
  router.post(
    '/refresh',
    validate({ body: refreshRequestSchema }),
    asyncHandler(async (req, res) => sendSuccess(res, await auth.refresh(req.body.refreshToken))),
  );
  router.post(
    '/logout',
    authenticate,
    validate({ body: logoutRequestSchema }),
    asyncHandler(async (req, res) => {
      await auth.logout(getSession(req), req.body.refreshToken);
      sendSuccess(res, { revoked: true });
    }),
  );
  return router;
}
