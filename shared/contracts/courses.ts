import { z } from 'zod';
import {
  hexColorSchema,
  idSchema,
  isoDateSchema,
  isoDateTimeSchema,
} from './common';
import { materialItemSchema } from './materials';
import { topicItemSchema } from './topics';

/** Request body for `POST /api/v1/courses`. `examDate` is strictly required (YYYY-MM-DD). */
export const createCourseRequestSchema = z.object({
  name: z.string().trim().min(1, 'Course name is required').max(120),
  examDate: isoDateSchema,
  credits: z.number().min(0.5).max(30).optional(),
  color: hexColorSchema.optional(),
});
export type CreateCourseRequest = z.infer<typeof createCourseRequestSchema>;

/** Request body for `PATCH /api/v1/courses/:id`. */
export const updateCourseRequestSchema = z
  .object({
    name: z.string().trim().min(1, 'Course name is required').max(120).optional(),
    examDate: isoDateSchema.optional(),
    credits: z.number().min(0.5).max(30).optional(),
    color: hexColorSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.examDate !== undefined ||
      data.credits !== undefined ||
      data.color !== undefined,
    { message: 'At least one course field must be provided' }
  );
export type UpdateCourseRequest = z.infer<typeof updateCourseRequestSchema>;

/** Course summary returned in list, create, and update responses. */
export const courseSummarySchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  examDate: isoDateSchema,
  credits: z.number().positive(),
  color: hexColorSchema,
  daysUntilExam: z.number().int(),
  topicCount: z.number().int().min(0),
  materialCount: z.number().int().min(0),
  avgMastery: z.number().min(0).max(1),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type CourseSummary = z.infer<typeof courseSummarySchema>;

/** Response payload for `GET /api/v1/courses`. */
export const courseListDataSchema = z.object({
  courses: z.array(courseSummarySchema),
});
export type CourseListData = z.infer<typeof courseListDataSchema>;

/** Response payload for `GET /api/v1/courses/:id`. */
export const courseDetailDataSchema = courseSummarySchema.extend({
  materials: z.array(materialItemSchema),
  topics: z.array(topicItemSchema),
  completedPlanItems: z.number().int().min(0),
  totalPlanItems: z.number().int().min(0),
  planCompletionRate: z.number().min(0).max(1),
});
export type CourseDetailData = z.infer<typeof courseDetailDataSchema>;
