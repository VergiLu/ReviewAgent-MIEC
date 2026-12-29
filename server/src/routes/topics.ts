import { Router, type RequestHandler } from 'express';
import type { PrismaClient, Topic } from '@prisma/client';
import {
  createManualTopicRequestSchema,
  regenerateTopicsRequestSchema,
} from '@review-agent/shared';
import { loadDemoFixtures, resolveFixtureCourse, type DemoFixtures } from '../ai/fixtures';
import { asyncHandler, HttpError, sendSuccess } from '../lib/http';
import { getAuthUserId } from '../middleware/auth';
import { assertCourseAccess } from '../services/access';
import type { JobWorker } from '../services/jobWorker';

export interface TopicsRouterDependencies {
  prisma: PrismaClient;
  authenticate: RequestHandler;
  worker: JobWorker;
  demoMode: boolean;
  fixtures?: DemoFixtures;
}

function toTopicItem(topic: Topic) {
  return {
    id: topic.id,
    courseId: topic.courseId,
    materialId: topic.materialId,
    name: topic.name,
    summary: topic.summary,
    importance: topic.importance,
    difficulty: topic.difficulty,
    minutes: topic.minutes,
    sourcePage: topic.sourcePage,
    sourceType: topic.sourceType,
    mastery: topic.mastery,
    createdAt: topic.createdAt,
    updatedAt: topic.updatedAt,
  };
}

/**
 * Course topic routes (contract §3.4, member C):
 * - GET  /api/v1/courses/:id/topics            (DEMO_MODE returns fixture placeholder topics when empty)
 * - POST /api/v1/courses/:id/topics            (manual fallback topic)
 * - POST /api/v1/courses/:id/topics/regenerate (re-run extraction as an async job)
 */
export function createTopicsRouter(deps: TopicsRouterDependencies): Router {
  const router = Router({ mergeParams: true });
  const { prisma, authenticate, worker, demoMode } = deps;

  router.get(
    '/',
    authenticate,
    asyncHandler(async (req, res) => {
      const userId = getAuthUserId(req);
      const course = await assertCourseAccess(prisma, req.params.id, userId);

      const topics = await prisma.topic.findMany({
        where: { courseId: course.id },
        orderBy: [{ sourcePage: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      });

      if (topics.length > 0) {
        sendSuccess(res, { topics: topics.map(toTopicItem) });
        return;
      }

      // Sprint 1 / Task 1.6: placeholder topics from DEMO_MODE fixtures before any upload.
      if (demoMode) {
        const fixtures = deps.fixtures ?? loadDemoFixtures();
        const fixtureCourse = resolveFixtureCourse(fixtures, { courseName: course.name });
        const now = new Date().toISOString();
        const placeholders = fixtureCourse.topics.map((topic, index) => ({
          id: `demo_topic_${course.id}_${index}`,
          courseId: course.id,
          materialId: null,
          name: topic.name,
          summary: topic.summary,
          importance: topic.importance,
          difficulty: topic.difficulty,
          minutes: topic.minutes,
          sourcePage: topic.sourcePage,
          sourceType: 'AI_EXTRACTED' as const,
          mastery: 0,
          createdAt: now,
          updatedAt: now,
        }));
        sendSuccess(res, { topics: placeholders });
        return;
      }

      sendSuccess(res, { topics: [] });
    }),
  );

  router.post(
    '/',
    authenticate,
    asyncHandler(async (req, res) => {
      const userId = getAuthUserId(req);
      const course = await assertCourseAccess(prisma, req.params.id, userId);
      const body = createManualTopicRequestSchema.parse(req.body);

      const topic = await prisma.topic.create({
        data: {
          courseId: course.id,
          materialId: null,
          name: body.name,
          summary: body.summary ?? '',
          importance: body.importance,
          difficulty: body.difficulty,
          minutes: body.minutes,
          sourcePage: body.sourcePage ?? null,
          sourceType: 'MANUAL',
          mastery: 0,
        },
      });

      sendSuccess(res, toTopicItem(topic), 201);
    }),
  );

  router.post(
    '/regenerate',
    authenticate,
    asyncHandler(async (req, res) => {
      const userId = getAuthUserId(req);
      const course = await assertCourseAccess(prisma, req.params.id, userId);
      const body = regenerateTopicsRequestSchema.parse(req.body ?? undefined);

      let material = null;
      if (body?.materialId) {
        material = await prisma.material.findFirst({
          where: { id: body.materialId, courseId: course.id },
        });
        if (!material) {
          throw new HttpError(404, 'NOT_FOUND', 'Material not found in this course');
        }
      } else {
        material =
          (await prisma.material.findFirst({
            where: { courseId: course.id, status: 'READY' },
            orderBy: { createdAt: 'desc' },
          })) ??
          (await prisma.material.findFirst({
            where: { courseId: course.id },
            orderBy: { createdAt: 'desc' },
          }));
      }

      if (!material) {
        throw new HttpError(404, 'NOT_FOUND', 'No material found for this course');
      }

      const running = await prisma.job.findFirst({
        where: {
          materialId: material.id,
          type: 'PARSE_AND_EXTRACT',
          status: { in: ['PENDING', 'PROCESSING'] },
        },
        select: { id: true },
      });
      if (running) {
        throw new HttpError(
          409,
          'JOB_ALREADY_RUNNING',
          'A topic extraction job is already running',
        );
      }

      const job = await prisma.job.create({
        data: {
          userId,
          courseId: course.id,
          materialId: material.id,
          type: 'PARSE_AND_EXTRACT',
          status: 'PENDING',
          progress: 0,
          stage: 'queued',
        },
      });
      worker.enqueue(job.id);

      sendSuccess(res, { jobId: job.id, status: 'PENDING' as const }, 202);
    }),
  );

  return router;
}
