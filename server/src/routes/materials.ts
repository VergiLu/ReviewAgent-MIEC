import fs from 'node:fs';
import path from 'node:path';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import type { PrismaClient } from '@prisma/client';
import { UPLOAD_LIMITS } from '@review-agent/shared';
import { asyncHandler, HttpError, sendSuccess } from '../lib/http';
import { createId } from '../lib/ids';
import { getAuthUserId } from '../middleware/auth';
import { assertCourseAccess } from '../services/access';
import { materialFileUrl, materialStorageKey, type JobWorker } from '../services/jobWorker';

export interface MaterialsRouterDependencies {
  prisma: PrismaClient;
  worker: JobWorker;
  uploadsDir: string;
  authenticate: RequestHandler;
}

const DAILY_UPLOAD_LIMIT = 5;
const PDF_MAGIC = '%PDF-';

function isValidPdf(file: Express.Multer.File): boolean {
  const magicOk = file.buffer.subarray(0, PDF_MAGIC.length).toString('latin1') === PDF_MAGIC;
  const typeOrNameOk =
    file.mimetype === UPLOAD_LIMITS.ALLOWED_MIME_TYPES[0] ||
    file.originalname.toLowerCase().endsWith('.pdf');
  return magicOk && typeOrNameOk && file.size > 0;
}

/**
 * Course material routes (Sprint 0.1 contract §3.4, member C):
 * - GET  /api/v1/courses/:id/materials
 * - POST /api/v1/courses/:id/materials  (PDF only, <= 20 MB, async: returns PENDING + jobId)
 */
export function createMaterialsRouter(deps: MaterialsRouterDependencies): Router {
  const router = Router({ mergeParams: true });
  const { prisma, worker, uploadsDir, authenticate } = deps;

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES,
      files: 1,
    },
  });

  router.get(
    '/',
    authenticate,
    asyncHandler(async (req, res) => {
      const userId = getAuthUserId(req);
      const course = await assertCourseAccess(prisma, req.params.id, userId);

      const materials = await prisma.material.findMany({
        where: { courseId: course.id },
        orderBy: { createdAt: 'desc' },
        include: {
          jobs: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { id: true },
          },
        },
      });

      sendSuccess(res, {
        materials: materials.map((material) => ({
          id: material.id,
          courseId: material.courseId,
          fileName: material.fileName,
          mimeType: material.mimeType,
          fileSize: material.fileSize,
          pageCount: material.pageCount,
          status: material.status,
          version: material.version,
          latestJobId: material.jobs[0]?.id ?? null,
          createdAt: material.createdAt,
          updatedAt: material.updatedAt,
        })),
      });
    }),
  );

  router.post(
    '/',
    authenticate,
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const userId = getAuthUserId(req);
      const course = await assertCourseAccess(prisma, req.params.id, userId);

      const file = req.file;
      if (!file) {
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'PDF file is required in multipart field "file"',
        );
      }
      if (!isValidPdf(file)) {
        throw new HttpError(400, 'INVALID_FILE_TYPE', 'Only PDF files are supported');
      }

      // Contract §6.3: at most 5 PDF uploads per user per day (UTC).
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const uploadsToday = await prisma.material.count({
        where: {
          course: { userId },
          createdAt: { gte: startOfDay },
        },
      });
      if (uploadsToday >= DAILY_UPLOAD_LIMIT) {
        throw new HttpError(429, 'RATE_LIMITED', 'Daily PDF upload limit reached (5 per day)');
      }

      const materialId = createId('mat');
      const originalName =
        path.basename(file.originalname || 'material.pdf').slice(0, 255) || 'material.pdf';
      const filePath = path.join(uploadsDir, materialStorageKey(materialId));

      await fs.promises.mkdir(uploadsDir, { recursive: true });
      await fs.promises.writeFile(filePath, file.buffer);

      try {
        const created = await prisma.$transaction(async (tx) => {
          const material = await tx.material.create({
            data: {
              id: materialId,
              courseId: course.id,
              fileName: originalName,
              fileUrl: materialFileUrl(materialId),
              mimeType: 'application/pdf',
              fileSize: file.size,
              pageCount: null,
              status: 'PENDING',
              version: 1,
            },
          });

          const job = await tx.job.create({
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

          return { material, job };
        });

        worker.enqueue(created.job.id);

        sendSuccess(
          res,
          {
            materialId: created.material.id,
            jobId: created.job.id,
            status: 'PENDING' as const,
            pageCount: null,
          },
          201,
        );
      } catch (error) {
        await fs.promises.rm(filePath, { force: true }).catch(() => undefined);
        throw error;
      }
    }),
  );

  return router;
}
