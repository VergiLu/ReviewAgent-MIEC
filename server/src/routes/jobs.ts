import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import { asyncHandler, HttpError, sendSuccess } from '../lib/http';
import { getAuthUserId } from '../middleware/auth';
import type { JobWorker } from '../services/jobWorker';

export interface JobsRouterDependencies {
  prisma: PrismaClient;
  worker: JobWorker;
  authenticate: RequestHandler;
}

/**
 * Background job status routes (contract §3.4, member C):
 * - GET  /api/v1/jobs/:id
 * - POST /api/v1/jobs/:id/retry  (FAILED only)
 */
export function createJobsRouter(deps: JobsRouterDependencies): Router {
  const router = Router({ mergeParams: true });
  const { prisma, worker, authenticate } = deps;

  router.get(
    '/:id',
    authenticate,
    asyncHandler(async (req, res) => {
      const userId = getAuthUserId(req);
      const job = await prisma.job.findUnique({ where: { id: req.params.id } });

      if (!job) {
        throw new HttpError(404, 'NOT_FOUND', 'Job not found');
      }
      if (job.userId !== userId) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this job');
      }

      sendSuccess(res, {
        id: job.id,
        type: job.type,
        status: job.status,
        progress: job.progress,
        stage: job.stage,
        materialId: job.materialId,
        courseId: job.courseId,
        error: job.error,
        errorCode: job.errorCode,
        attempts: job.attempts,
        updatedAt: job.updatedAt,
      });
    }),
  );

  router.post(
    '/:id/retry',
    authenticate,
    asyncHandler(async (req, res) => {
      const userId = getAuthUserId(req);
      const job = await prisma.job.findUnique({ where: { id: req.params.id } });

      if (!job) {
        throw new HttpError(404, 'NOT_FOUND', 'Job not found');
      }
      if (job.userId !== userId) {
        throw new HttpError(403, 'FORBIDDEN', 'You do not have access to this job');
      }
      if (job.status === 'PENDING' || job.status === 'PROCESSING') {
        throw new HttpError(409, 'JOB_ALREADY_RUNNING', 'Job is already running');
      }
      if (job.status !== 'FAILED') {
        throw new HttpError(400, 'VALIDATION_ERROR', 'Only failed jobs can be retried');
      }

      await prisma.$transaction([
        prisma.job.update({
          where: { id: job.id },
          data: {
            status: 'PENDING',
            progress: 0,
            stage: 'queued',
            error: null,
            errorCode: null,
            finishedAt: null,
          },
        }),
        ...(job.materialId
          ? [
              prisma.material.updateMany({
                where: { id: job.materialId },
                data: { status: 'PENDING' },
              }),
            ]
          : []),
      ]);

      worker.enqueue(job.id);

      sendSuccess(res, { jobId: job.id, status: 'PENDING' as const }, 202);
    }),
  );

  return router;
}
