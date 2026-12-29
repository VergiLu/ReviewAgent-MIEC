import type { PrismaClient } from '@prisma/client';
import { createCourseRequestSchema, updateCourseRequestSchema } from '@review-agent/shared';
import { Router, type RequestHandler } from 'express';
import { asyncHandler, sendSuccess } from '../lib/http';
import { getAuthUserId, requireOwner } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { CourseService } from '../services/course';

export function createCoursesRouter(
  prisma: PrismaClient,
  uploadsDir: string,
  authenticate: RequestHandler,
) {
  const router = Router();
  const courses = new CourseService(prisma, uploadsDir);
  const owner = requireOwner(prisma);

  router.get(
    '/',
    authenticate,
    asyncHandler(async (req, res) => {
      sendSuccess(res, await courses.list(getAuthUserId(req)));
    }),
  );
  router.post(
    '/',
    authenticate,
    validate({ body: createCourseRequestSchema }),
    asyncHandler(async (req, res) => {
      sendSuccess(res, await courses.create(getAuthUserId(req), req.body), 201);
    }),
  );
  router.get(
    '/:id',
    authenticate,
    owner,
    asyncHandler(async (req, res) => {
      sendSuccess(res, await courses.detail(getAuthUserId(req), req.params.id));
    }),
  );
  router.patch(
    '/:id',
    authenticate,
    owner,
    validate({ body: updateCourseRequestSchema }),
    asyncHandler(async (req, res) => {
      sendSuccess(res, await courses.update(getAuthUserId(req), req.params.id, req.body));
    }),
  );
  router.delete(
    '/:id',
    authenticate,
    owner,
    asyncHandler(async (req, res) => {
      await courses.delete(getAuthUserId(req), req.params.id);
      res.sendStatus(204);
    }),
  );
  return router;
}
