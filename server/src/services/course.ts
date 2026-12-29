import { rm } from 'node:fs/promises';
import path from 'node:path';
import { Prisma, type Course, type PrismaClient } from '@prisma/client';
import type {
  CourseDetailData,
  CourseSummary,
  CreateCourseRequest,
  UpdateCourseRequest,
} from '@review-agent/shared';
import { HttpError } from '../lib/http';
import { logger } from '../lib/logger';
import { materialFileUrl, materialStorageKey } from './jobWorker';

const summaryFields = {
  _count: { select: { materials: true } },
  topics: { select: { mastery: true } },
} satisfies Prisma.CourseInclude;

type SummaryRow = Course & { topics: { mastery: number }[]; _count: { materials: number } };

function summary(course: SummaryRow, today = new Date()): CourseSummary {
  const { id, name, examDate, credits, color, topics, createdAt, updatedAt } = course;
  const utcDay = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return {
    id,
    name,
    credits,
    color,
    examDate: examDate.toISOString().slice(0, 10),
    daysUntilExam: (examDate.getTime() - utcDay) / 86_400_000,
    topicCount: topics.length,
    materialCount: course._count.materials,
    avgMastery: topics.length ? topics.reduce((n, t) => n + t.mastery, 0) / topics.length : 0,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

const missingCourse = () => new HttpError(404, 'NOT_FOUND', 'Course not found');

export class CourseService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly uploadsDir: string,
  ) {}

  async list(userId: string) {
    const rows = await this.prisma.course.findMany({
      where: { userId },
      orderBy: [{ examDate: 'asc' }, { id: 'asc' }],
      include: summaryFields,
    });
    const today = new Date();
    return { courses: rows.map((row) => summary(row, today)) };
  }

  async create(userId: string, input: CreateCourseRequest) {
    const course = await this.prisma.course.create({
      data: { ...input, userId, examDate: new Date(input.examDate) },
      include: summaryFields,
    });
    return summary(course);
  }

  async detail(userId: string, id: string): Promise<CourseDetailData> {
    const row = await this.prisma.course.findUnique({
      where: { id, userId },
      include: {
        _count: { select: { materials: true, planItems: true } },
        planItems: { where: { status: 'DONE' }, select: { id: true } },
        topics: {
          orderBy: [
            { sourcePage: { sort: 'asc', nulls: 'last' } },
            { createdAt: 'asc' },
            { id: 'asc' },
          ],
        },
        materials: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            courseId: true,
            fileName: true,
            mimeType: true,
            fileSize: true,
            pageCount: true,
            status: true,
            version: true,
            createdAt: true,
            updatedAt: true,
            jobs: {
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              take: 1,
              select: { id: true },
            },
          },
        },
      },
    });
    if (!row) throw missingCourse();
    const completedPlanItems = row.planItems.length;
    const totalPlanItems = row._count.planItems;
    return {
      ...summary(row),
      completedPlanItems,
      totalPlanItems,
      planCompletionRate: totalPlanItems ? completedPlanItems / totalPlanItems : 0,
      topics: row.topics.map(({ createdAt, updatedAt, ...topic }) => ({
        ...topic,
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
      })),
      materials: row.materials.map(({ createdAt, updatedAt, jobs, ...material }) => ({
        ...material,
        latestJobId: jobs[0]?.id ?? null,
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
      })),
    };
  }

  async update(userId: string, id: string, input: UpdateCourseRequest) {
    const { examDate, ...fields } = input;
    try {
      const course = await this.prisma.course.update({
        where: { id, userId },
        data: { ...fields, examDate: examDate ? new Date(examDate) : undefined },
        include: summaryFields,
      });
      return summary(course);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025')
        throw missingCourse();
      throw error;
    }
  }

  async delete(userId: string, id: string): Promise<void> {
    // Lock the parent while capturing storage keys, so no upload can attach between
    // our read and the FK cascade. Remove local files only after the transaction commits.
    const files = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "Course" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`;
      if (!locked.length) throw missingCourse();
      const materials = await tx.material.findMany({
        where: { courseId: id },
        select: { id: true, fileUrl: true },
      });
      await tx.course.delete({ where: { id, userId } });
      return materials;
    });
    for (const file of files) {
      if (!/^[a-z0-9_-]+$/i.test(file.id) || file.fileUrl !== materialFileUrl(file.id)) continue;
      await rm(path.join(this.uploadsDir, materialStorageKey(file.id)), { force: true }).catch(
        () => {
          logger.warn('material_cleanup_failed', { materialId: file.id });
        },
      );
    }
  }
}
