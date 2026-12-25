import { z } from 'zod';
import {
  hexColorSchema,
  idSchema,
  isoDateSchema,
  timeHHmmSchema,
} from './common';
import { topicSourceTypeSchema } from './topics';

/** Request body for `PATCH /api/v1/me/settings`. */
export const updateSettingsRequestSchema = z
  .object({
    displayName: z.string().trim().min(1, 'Display name is required').max(80).optional(),
    dailyHours: z.number().min(0.5).max(16).optional(),
    reminderTime: timeHHmmSchema.optional(),
  })
  .refine(
    (data) =>
      data.displayName !== undefined ||
      data.dailyHours !== undefined ||
      data.reminderTime !== undefined,
    { message: 'At least one setting field must be provided' }
  );
export type UpdateSettingsRequest = z.infer<typeof updateSettingsRequestSchema>;

/** Per-course progress summary inside `GET /api/v1/me/progress`. */
export const courseProgressItemSchema = z.object({
  courseId: idSchema,
  courseName: z.string().min(1),
  color: hexColorSchema,
  examDate: isoDateSchema,
  daysUntilExam: z.number().int(),
  completedItems: z.number().int().min(0),
  totalItems: z.number().int().min(0),
  completionRate: z.number().min(0).max(1),
  avgMastery: z.number().min(0).max(1),
});
export type CourseProgressItem = z.infer<typeof courseProgressItemSchema>;

/** Per-topic mastery entry inside `GET /api/v1/me/progress`. */
export const topicMasteryItemSchema = z.object({
  topicId: idSchema,
  courseId: idSchema,
  courseName: z.string().min(1),
  topicName: z.string().min(1),
  mastery: z.number().min(0).max(1),
  sourceType: topicSourceTypeSchema,
});
export type TopicMasteryItem = z.infer<typeof topicMasteryItemSchema>;

/** Response payload for `GET /api/v1/me/progress`. */
export const userProgressDataSchema = z.object({
  planCompletionRate: z.number().min(0).max(1),
  quizAverageAccuracy: z.number().min(0).max(1).nullable(),
  totalStudyMinutes: z.number().int().min(0),
  completedItems: z.number().int().min(0),
  totalItems: z.number().int().min(0),
  courseProgress: z.array(courseProgressItemSchema),
  topicMasteries: z.array(topicMasteryItemSchema),
});
export type UserProgressData = z.infer<typeof userProgressDataSchema>;

/** Optional confirmation body for `DELETE /api/v1/me`. */
export const deleteMeRequestSchema = z
  .object({
    confirm: z.literal(true).optional(),
  })
  .optional();
export type DeleteMeRequest = z.infer<typeof deleteMeRequestSchema>;

/** Response payload for `DELETE /api/v1/me`. */
export const deleteMeResponseDataSchema = z.object({
  deleted: z.literal(true),
});
export type DeleteMeResponseData = z.infer<typeof deleteMeResponseDataSchema>;
