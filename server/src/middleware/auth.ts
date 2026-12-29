import type { Request, RequestHandler } from 'express';
import { asyncHandler, HttpError } from '../lib/http';
import { assertCourseAccess } from '../services/access';
import type { AuthService, Session } from '../services/auth';
import type { PrismaClient } from '@prisma/client';
import { idSchema } from '@review-agent/shared';

interface AuthenticatedRequest extends Request {
  auth?: Session;
}

/** One guard for accounts, courses, materials, topics and extraction jobs. */
export function createRequireAuth(auth: Pick<AuthService, 'authenticate'>): RequestHandler {
  return asyncHandler(async (req: AuthenticatedRequest, _res, next) => {
    const bearer = /^Bearer +([^\s]+)$/i.exec(req.headers.authorization ?? '');
    if (!bearer?.[1]) throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required');
    req.auth = await auth.authenticate(bearer[1]);
    next();
  });
}

export function getSession(req: AuthenticatedRequest): Session {
  if (!req.auth) throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required');
  return req.auth;
}

export function getAuthUserId(req: Request): string {
  return getSession(req).userId;
}

export function requireOwner(prisma: PrismaClient): RequestHandler {
  return asyncHandler(async (req, _res, next) => {
    await assertCourseAccess(prisma, idSchema.parse(req.params.id), getAuthUserId(req));
    next();
  });
}
