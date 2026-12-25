import { z } from 'zod';
import {
  idSchema,
  isoDateTimeSchema,
  positivePageSchema,
} from './common';

/** Upload constraints for course materials (PDF only, <= 20 MB). */
export const UPLOAD_LIMITS = {
  MAX_FILE_SIZE_BYTES: 20 * 1024 * 1024,
  ALLOWED_MIME_TYPES: ['application/pdf'] as const,
} as const;

/** Unified processing lifecycle matching Prisma `MaterialStatus`. */
export const materialStatusSchema = z.enum([
  'PENDING',
  'PROCESSING',
  'READY',
  'FAILED',
]);
export type MaterialStatus = z.infer<typeof materialStatusSchema>;

/** Background job types matching Prisma `JobType`. */
export const jobTypeSchema = z.enum([
  'PARSE_AND_EXTRACT',
  'GENERATE_REVIEW',
  'PARSE_PAST_PAPER',
]);
export type JobType = z.infer<typeof jobTypeSchema>;

/** Unified background job lifecycle matching Prisma `JobStatus`. */
export const jobStatusSchema = z.enum([
  'PENDING',
  'PROCESSING',
  'READY',
  'FAILED',
]);
export type JobStatus = z.infer<typeof jobStatusSchema>;

/** Course material representation returned by material list and course detail endpoints. */
export const materialItemSchema = z.object({
  id: idSchema,
  courseId: idSchema,
  fileName: z.string().min(1),
  mimeType: z.string().min(1),
  fileSize: z.number().int().min(1),
  pageCount: positivePageSchema.nullable(),
  status: materialStatusSchema,
  version: z.number().int().min(1),
  latestJobId: idSchema.nullable().optional(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type MaterialItem = z.infer<typeof materialItemSchema>;

/** Response payload for `GET /api/v1/courses/:id/materials`. */
export const materialListDataSchema = z.object({
  materials: z.array(materialItemSchema),
});
export type MaterialListData = z.infer<typeof materialListDataSchema>;

/**
 * Response payload for `POST /api/v1/courses/:id/materials` (HTTP 201).
 * Upload is strictly asynchronous: `status` is always `'PENDING'` and `pageCount` is `null`
 * until the pdfjs-dist worker completes parsing.
 */
export const uploadMaterialResponseDataSchema = z.object({
  materialId: idSchema,
  jobId: idSchema,
  status: z.literal('PENDING'),
  pageCount: z.null(),
});
export type UploadMaterialResponseData = z.infer<
  typeof uploadMaterialResponseDataSchema
>;

/**
 * Response payload for `GET /api/v1/jobs/:id`.
 * `errorCode` carries an `ApiErrorCode` (e.g. `SCANNED_PDF_UNSUPPORTED`) or worker code
 * such as `WORKER_INTERRUPTED` when `status === 'FAILED'`.
 */
export const jobStatusDataSchema = z.object({
  id: idSchema,
  type: jobTypeSchema,
  status: jobStatusSchema,
  progress: z.number().int().min(0).max(100),
  stage: z.string().nullable(),
  materialId: idSchema.nullable(),
  courseId: idSchema.nullable(),
  error: z.string().nullable(),
  errorCode: z.string().nullable(),
  attempts: z.number().int().min(0).optional(),
  updatedAt: isoDateTimeSchema,
});
export type JobStatusData = z.infer<typeof jobStatusDataSchema>;

/** Response payload for `POST /api/v1/jobs/:id/retry` (HTTP 202). */
export const retryJobResponseDataSchema = z.object({
  jobId: idSchema,
  status: z.literal('PENDING'),
});
export type RetryJobResponseData = z.infer<typeof retryJobResponseDataSchema>;
