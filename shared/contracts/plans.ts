import { z } from 'zod';
import {
  hexColorSchema,
  idSchema,
  isoDateSchema,
  isoDateTimeSchema,
} from './common';

export const SCHEDULER_CONSTANTS = {
  DEFAULT_DAILY_HOURS: 3.0,
  DEFAULT_BUFFER_RATIO: 0.2,
  MAX_REGULAR_CAPACITY_RATIO: 1.0,
  MAX_ROLLOVER_CAPACITY_RATIO: 1.2,
  SPACED_REVIEW_OFFSETS_DAYS: [1, 3, 7] as const,
  ACTIVE_EXAM_WINDOW_DAYS: 14,
  IMMINENT_EXAM_DAYS: 7,
  IMMINENT_SINGLE_COURSE_MAX_SHARE: 0.5,
  MASTERY_LOW_THRESHOLD: 0.6,
  MASTERY_HIGH_THRESHOLD: 0.85,
  REPLAN_EXTRA_REVIEW_MINUTES: 20,
  REPLAN_WINDOW_DAYS: 2,
  MIN_SLOT_MINUTES: 15,
} as const;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_PLAN_RANGE_SPAN_DAYS = 31;

function diffIsoDateDays(from: string, to: string): number {
  const fromMs = Date.parse(`${from}T00:00:00.000Z`);
  const toMs = Date.parse(`${to}T00:00:00.000Z`);
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

export const planItemTypeSchema = z.enum(['LEARN', 'REVIEW']);
export type PlanItemType = z.infer<typeof planItemTypeSchema>;

export const planItemStatusSchema = z.enum(['PENDING', 'DONE', 'SKIPPED']);
export type PlanItemStatus = z.infer<typeof planItemStatusSchema>;

export const generatePlanRequestSchema = z.object({
  startDate: isoDateSchema.optional(),
  horizonDays: z.number().int().min(1).max(60).optional(),
  courseIds: z.array(idSchema).min(1).optional(),
  bufferRatio: z.number().min(0).max(0.5).optional(),
  preserveCompleted: z.boolean().optional(),
});
export type GeneratePlanRequest = z.infer<typeof generatePlanRequestSchema>;

export const planItemDetailSchema = z.object({
  id: idSchema,
  courseId: idSchema,
  courseName: z.string().trim().min(1),
  courseColor: hexColorSchema,
  topicId: idSchema,
  topicName: z.string().trim().min(1),
  date: isoDateSchema,
  minutes: z.number().int().min(1),
  type: planItemTypeSchema,
  status: planItemStatusSchema,
  completedAt: isoDateTimeSchema.nullable(),
});
export type PlanItemDetail = z.infer<typeof planItemDetailSchema>;

export const planDaySchema = z.object({
  date: isoDateSchema,
  totalMinutes: z.number().int().min(0),
  completedMinutes: z.number().int().min(0),
  items: z.array(planItemDetailSchema),
});
export type PlanDay = z.infer<typeof planDaySchema>;

export const generatePlanResponseDataSchema = z.object({
  generatedAt: isoDateTimeSchema,
  dailyCapacityMinutes: z.number().int().min(1),
  totalMinutes: z.number().int().min(0),
  days: z.array(planDaySchema),
  warnings: z.array(z.string()),
});
export type GeneratePlanResponseData = z.infer<
  typeof generatePlanResponseDataSchema
>;

export const todayPlanQuerySchema = z.object({
  date: isoDateSchema.optional(),
});
export type TodayPlanQuery = z.infer<typeof todayPlanQuerySchema>;

export const todayPlanResponseDataSchema = z.object({
  date: isoDateSchema,
  dailyCapacityMinutes: z.number().int().min(1),
  scheduledMinutes: z.number().int().min(0),
  completedMinutes: z.number().int().min(0),
  completionRate: z.number().min(0).max(1),
  items: z.array(planItemDetailSchema),
});
export type TodayPlanResponseData = z.infer<typeof todayPlanResponseDataSchema>;

export const planRangeQuerySchema = z
  .object({
    from: isoDateSchema,
    to: isoDateSchema,
  })
  .superRefine(({ from, to }, ctx) => {
    const spanDays = diffIsoDateDays(from, to);
    if (spanDays < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: 'to date must be on or after from date',
      });
      return;
    }
    if (spanDays > MAX_PLAN_RANGE_SPAN_DAYS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['to'],
        message: `Date range span must not exceed ${MAX_PLAN_RANGE_SPAN_DAYS} days`,
      });
    }
  });
export type PlanRangeQuery = z.infer<typeof planRangeQuerySchema>;

export const planRangeResponseDataSchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
  dailyCapacityMinutes: z.number().int().min(1),
  days: z.array(planDaySchema),
});
export type PlanRangeResponseData = z.infer<typeof planRangeResponseDataSchema>;

export const updatePlanItemRequestSchema = z
  .object({
    status: planItemStatusSchema.optional(),
    date: isoDateSchema.optional(),
  })
  .refine((value) => value.status !== undefined || value.date !== undefined, {
    message: 'At least one of status or date must be provided',
  });
export type UpdatePlanItemRequest = z.infer<typeof updatePlanItemRequestSchema>;
