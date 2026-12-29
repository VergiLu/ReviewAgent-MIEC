import fs from 'node:fs';
import path from 'node:path';
import type { Job, Material, PrismaClient } from '@prisma/client';
import type { ExtractedPage, LlmProviderContract } from '@review-agent/shared';
import { LlmRequestError, LlmUnavailableError } from '../ai/errors';
import { extractTopics, type TopicExtractionResult } from '../ai/topics';
import { chunkPages } from '../lib/chunk';
import { extractPages } from '../lib/pdf';

export const MAX_JOB_ATTEMPTS = 3;

export function materialStorageKey(materialId: string): string {
  return `${materialId}.pdf`;
}

export function materialFileUrl(materialId: string): string {
  return `local://uploads/${materialStorageKey(materialId)}`;
}

/** Maps a stored `Material.fileUrl` (`local://uploads/<id>.pdf`) to a local absolute path. */
export function resolveMaterialFilePath(
  uploadsDir: string,
  material: Pick<Material, 'id' | 'fileUrl'>,
): string {
  const prefix = 'local://uploads/';
  const key = material.fileUrl.startsWith(prefix)
    ? material.fileUrl.slice(prefix.length)
    : `${material.id}.pdf`;
  return path.join(uploadsDir, path.basename(key));
}

export interface JobWorkerDependencies {
  prisma: PrismaClient;
  uploadsDir: string;
  /** Lazy LLM accessor so the server can boot even before an API key is configured. */
  getLlm: () => LlmProviderContract;
  logger?: Pick<Console, 'info' | 'warn' | 'error'>;
}

type JobWithRelations = Job & {
  material: Material | null;
  course: { id: string; name: string } | null;
};

/**
 * In-process sequential Job Worker (contract §5.4).
 * - Status flow: PENDING -> PROCESSING -> READY | FAILED.
 * - `start()` resets PROCESSING jobs left over from a crash/restart: attempts >= 3 becomes
 *   FAILED with `WORKER_INTERRUPTED`, otherwise the job is reset to PENDING and re-enqueued.
 * - Materials are never parsed synchronously inside an HTTP request.
 */
export class JobWorker {
  private readonly prisma: PrismaClient;
  private readonly uploadsDir: string;
  private readonly getLlm: () => LlmProviderContract;
  private readonly logger: Pick<Console, 'info' | 'warn' | 'error'>;

  private readonly queue: string[] = [];
  private readonly queued = new Set<string>();
  private running = false;
  private stopped = false;
  private waiters: Array<() => void> = [];

  constructor(deps: JobWorkerDependencies) {
    this.prisma = deps.prisma;
    this.uploadsDir = deps.uploadsDir;
    this.getLlm = deps.getLlm;
    this.logger = deps.logger ?? console;
  }

  /** Startup hook: recover interrupted jobs, then resume all queued PENDING jobs. */
  async start(): Promise<{ reset: number; failed: number; requeued: number }> {
    const result = await this.recoverInterruptedJobs();
    const pending = await this.prisma.job.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    for (const job of pending) {
      this.enqueue(job.id);
    }
    return { ...result, requeued: pending.length };
  }

  async recoverInterruptedJobs(): Promise<{ reset: number; failed: number }> {
    const processing = await this.prisma.job.findMany({
      where: { status: 'PROCESSING' },
      orderBy: { createdAt: 'asc' },
    });

    let reset = 0;
    let failed = 0;

    for (const job of processing) {
      if (job.attempts >= MAX_JOB_ATTEMPTS) {
        await this.prisma.$transaction([
          this.prisma.job.update({
            where: { id: job.id },
            data: {
              status: 'FAILED',
              stage: 'failed',
              error: 'The worker was interrupted too many times while processing this job.',
              errorCode: 'WORKER_INTERRUPTED',
              finishedAt: new Date(),
            },
          }),
          ...(job.materialId
            ? [
                this.prisma.material.updateMany({
                  where: { id: job.materialId },
                  data: { status: 'FAILED' },
                }),
              ]
            : []),
        ]);
        failed += 1;
      } else {
        await this.prisma.$transaction([
          this.prisma.job.update({
            where: { id: job.id },
            data: { status: 'PENDING', stage: 'queued', progress: 0, error: null, errorCode: null },
          }),
          ...(job.materialId
            ? [
                this.prisma.material.updateMany({
                  where: { id: job.materialId },
                  data: { status: 'PENDING' },
                }),
              ]
            : []),
        ]);
        reset += 1;
      }
    }

    if (processing.length > 0) {
      this.logger.info(`[job-worker] recovered interrupted jobs: reset=${reset}, failed=${failed}`);
    }
    return { reset, failed };
  }

  enqueue(jobId: string): void {
    if (this.stopped || this.queued.has(jobId)) {
      return;
    }
    this.queued.add(jobId);
    this.queue.push(jobId);
    this.kick();
  }

  /** Resolves once the queue is empty and no job is running (used by tests). */
  whenIdle(): Promise<void> {
    if (!this.running && this.queue.length === 0) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.waiters.push(resolve);
    });
  }

  stop(): void {
    this.stopped = true;
    this.notifyIfIdle();
  }

  private kick(): void {
    if (this.running || this.stopped) {
      return;
    }
    this.running = true;
    void this.drain().finally(() => {
      this.running = false;
      if (this.queue.length > 0 && !this.stopped) {
        this.kick();
      } else {
        this.notifyIfIdle();
      }
    });
  }

  private notifyIfIdle(): void {
    if (!this.running && this.queue.length === 0) {
      const pendingWaiters = this.waiters;
      this.waiters = [];
      for (const resolve of pendingWaiters) {
        resolve();
      }
    }
  }

  private async drain(): Promise<void> {
    while (this.queue.length > 0 && !this.stopped) {
      const jobId = this.queue.shift();
      if (jobId === undefined) {
        break;
      }
      this.queued.delete(jobId);
      try {
        await this.processJob(jobId);
      } catch (error) {
        this.logger.error('[job-worker] unexpected processing error', error);
      }
    }
  }

  private async processJob(jobId: string): Promise<void> {
    const job = await this.prisma.job.findUnique({
      where: { id: jobId },
      include: { material: true, course: { select: { id: true, name: true } } },
    });

    if (!job || job.status !== 'PENDING') {
      return;
    }

    if (job.type !== 'PARSE_AND_EXTRACT') {
      await this.failJob(
        job,
        'This job type is not supported by the worker yet.',
        'INTERNAL_ERROR',
      );
      return;
    }

    if (!job.material) {
      await this.failJob(job, 'The material for this job no longer exists.', 'INTERNAL_ERROR');
      return;
    }

    await this.processParseAndExtract(
      job as JobWithRelations,
      job.material,
      job.course?.name ?? '',
    );
  }

  private async processParseAndExtract(
    job: JobWithRelations,
    material: Material,
    courseName: string,
  ): Promise<void> {
    await this.prisma.job.update({
      where: { id: job.id },
      data: {
        status: 'PROCESSING',
        progress: 5,
        stage: 'parsing',
        attempts: { increment: 1 },
        startedAt: new Date(),
        finishedAt: null,
        error: null,
        errorCode: null,
      },
    });
    await this.prisma.material.update({
      where: { id: material.id },
      data: { status: 'PROCESSING' },
    });

    let pages: ExtractedPage[];
    try {
      const filePath = resolveMaterialFilePath(this.uploadsDir, material);
      const buffer = await fs.promises.readFile(filePath);
      pages = await extractPages(new Uint8Array(buffer));
    } catch (error) {
      this.logger.warn(`[job-worker] failed to parse material ${material.id}`, error);
      await this.failJob(
        job,
        'Unable to read or parse the uploaded PDF file.',
        'INTERNAL_ERROR',
        material.id,
      );
      return;
    }

    const totalChars = pages.reduce((sum, page) => sum + page.charCount, 0);
    if (pages.length === 0 || totalChars < 100) {
      await this.failJob(
        job,
        'This PDF has almost no extractable text. It may be a scanned document; enter topics manually instead.',
        'SCANNED_PDF_UNSUPPORTED',
        material.id,
      );
      return;
    }

    await this.prisma.material.update({
      where: { id: material.id },
      data: { pageCount: pages.length },
    });
    await this.prisma.job.update({
      where: { id: job.id },
      data: { progress: 35, stage: 'chunking' },
    });

    const chunks = chunkPages(pages, material.id);
    const chunkRows = chunks.map((chunk) => ({
      materialId: material.id,
      page: chunk.page,
      chunkIndex: chunk.chunkIndex,
      text: chunk.text,
      tokenCount: chunk.tokenCount,
      embedding: [] as number[],
    }));

    await this.prisma.$transaction([
      this.prisma.chunk.deleteMany({ where: { materialId: material.id } }),
      ...(chunkRows.length > 0 ? [this.prisma.chunk.createMany({ data: chunkRows })] : []),
    ]);

    await this.prisma.job.update({
      where: { id: job.id },
      data: { progress: 55, stage: 'extracting_topics' },
    });

    let extraction: TopicExtractionResult;
    try {
      const llm = this.getLlm();
      extraction = await extractTopics({
        courseName,
        fileName: material.fileName,
        pages,
        llm,
      });
    } catch (error) {
      const isAiUnavailable =
        error instanceof LlmUnavailableError || error instanceof LlmRequestError;
      this.logger.warn(`[job-worker] topic extraction failed for material ${material.id}`, error);
      await this.failJob(
        job,
        isAiUnavailable
          ? 'The AI service is unavailable. Retry later or enter topics manually.'
          : 'Topic extraction failed. Retry or enter topics manually.',
        isAiUnavailable ? 'LLM_UNAVAILABLE' : 'INTERNAL_ERROR',
        material.id,
      );
      return;
    }

    await this.prisma.$transaction(async (tx) => {
      // Regeneration replaces AI-extracted topics for this material; manual topics are kept.
      await tx.topic.deleteMany({
        where: { materialId: material.id, sourceType: 'AI_EXTRACTED' },
      });
      if (extraction.topics.length > 0) {
        await tx.topic.createMany({
          data: extraction.topics.map((topic) => ({
            courseId: job.courseId ?? material.courseId,
            materialId: material.id,
            name: topic.name,
            summary: topic.summary,
            importance: topic.importance,
            difficulty: topic.difficulty,
            minutes: topic.minutes,
            sourcePage: Math.min(Math.max(1, topic.sourcePage), pages.length),
            sourceType: 'AI_EXTRACTED' as const,
            mastery: 0,
          })),
        });
      }
      // Once a poll sees READY, the outline and its material must both be readable.
      await tx.material.update({
        where: { id: material.id },
        data: { status: 'READY' },
      });
      await tx.job.update({
        where: { id: job.id },
        data: {
          status: 'READY',
          progress: 100,
          stage: 'done',
          finishedAt: new Date(),
          error: null,
          errorCode: null,
        },
      });
    });
  }

  private async failJob(
    job: Pick<Job, 'id' | 'materialId'>,
    message: string,
    errorCode: string,
    materialId?: string,
  ): Promise<void> {
    const resolvedMaterialId = materialId ?? job.materialId ?? undefined;
    await this.prisma.$transaction([
      this.prisma.job.update({
        where: { id: job.id },
        data: {
          status: 'FAILED',
          stage: 'failed',
          error: message,
          errorCode,
          finishedAt: new Date(),
        },
      }),
      ...(resolvedMaterialId
        ? [
            this.prisma.material.updateMany({
              where: { id: resolvedMaterialId },
              data: { status: 'FAILED' },
            }),
          ]
        : []),
    ]);
  }
}
