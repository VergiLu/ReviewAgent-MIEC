import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { HttpError } from '../lib/http';

export interface AuthContext {
  userId: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

/**
 * Bearer access-token guard shared by C-owned routes (materials / jobs / topics).
 * Verifies the HS256 JWT with `JWT_ACCESS_SECRET` and stores `{ userId }` on `req.auth`,
 * matching the Sprint 0.1 auth contract (member B's auth module signs the same payload).
 * Member B can replace this with the full auth middleware without touching route handlers.
 */
export function createRequireAuth(secret: string): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    try {
      const payload = jwt.verify(token, secret);
      const userId =
        typeof payload === 'string'
          ? undefined
          : typeof payload.sub === 'string'
            ? payload.sub
            : typeof (payload as { userId?: unknown }).userId === 'string'
              ? (payload as { userId: string }).userId
              : undefined;

      if (!userId) {
        next(new HttpError(401, 'UNAUTHORIZED', 'Invalid access token'));
        return;
      }

      (req as AuthenticatedRequest).auth = { userId };
      next();
    } catch {
      next(new HttpError(401, 'UNAUTHORIZED', 'Invalid or expired access token'));
    }
  };
}

/** Test helper / future middleware bridge to attach the authenticated user. */
export function setAuthContext(req: Request, userId: string): void {
  (req as AuthenticatedRequest).auth = { userId };
}

export function getAuthUserId(req: Request): string {
  const auth = (req as AuthenticatedRequest).auth;
  if (!auth?.userId) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return auth.userId;
}
