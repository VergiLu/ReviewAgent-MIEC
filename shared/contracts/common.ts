import { z } from 'zod';

/**
 * Frozen unified REST API error codes (Sprint 0.1 Contract §2).
 * Single source of truth shared across backend routes, error handlers, and mobile clients.
 */
export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'INVALID_FILE_TYPE',
  'SCANNED_PDF_UNSUPPORTED',
  'UNAUTHORIZED',
  'INVALID_CREDENTIALS',
  'REFRESH_TOKEN_INVALID',
  'FORBIDDEN',
  'NOT_FOUND',
  'EMAIL_TAKEN',
  'JOB_ALREADY_RUNNING',
  'FILE_TOO_LARGE',
  'RATE_LIMITED',
  'LLM_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

/** Trimmed non-empty entity identifier (CUID / UUID / fixture ID). */
export const idSchema = z.string().trim().min(1, 'ID is required').max(128);

/** Strictly 1-based page number extracted via pdfjs-dist. */
export const positivePageSchema = z.number().int().min(1);

/** 6-digit hexadecimal RGB color code (e.g. #3B82F6). */
export const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a 6-digit hex code (e.g. #3B82F6)');

/** 24-hour clock time string in HH:mm format (e.g. 09:00, 23:59). */
export const timeHHmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be in HH:mm 24-hour format');

/**
 * Password policy (FR-01 & Integration Test #2):
 * 8-128 chars with at least one uppercase letter, one lowercase letter, and one digit.
 */
export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one digit');

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidUtcCalendarDate(value: string): boolean {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const utcDate = new Date(0);
  utcDate.setUTCFullYear(year, month - 1, day);

  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

/**
 * Pure calendar date (YYYY-MM-DD) validated against the real UTC Gregorian calendar.
 * Rejects impossible dates such as '2026-13-40' and '2026-02-30'.
 */
export const isoDateSchema = z
  .string()
  .regex(ISO_DATE_REGEX, 'Date must be in YYYY-MM-DD format')
  .refine(isValidUtcCalendarDate, 'Invalid calendar date');

export type IsoDate = z.infer<typeof isoDateSchema>;

/** ISO 8601 timestamp string (UTC 'Z' or explicit timezone offset). */
export const isoDateTimeSchema = z.string().datetime({ offset: true });
export type IsoDateTime = z.infer<typeof isoDateTimeSchema>;

export const apiErrorSchema = z.object({
  code: apiErrorCodeSchema,
  message: z.string().min(1),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;

export const apiMetaSchema = z.object({
  requestId: z.string().min(1),
  timestamp: isoDateTimeSchema,
  demoMode: z.boolean(),
});
export type ApiMeta = z.infer<typeof apiMetaSchema>;

/**
 * Unified REST API response envelope `{ data, error, meta }`.
 * Both `data` and `error` are nullable to also support special cases such as
 * `POST /api/v1/courses/:id/ask` returning HTTP 200 with structured `data` + `NOT_FOUND` error.
 */
export function createApiResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    data: dataSchema.nullable(),
    error: apiErrorSchema.nullable(),
    meta: apiMetaSchema,
  });
}

export interface ApiResponse<T> {
  data: T | null;
  error: ApiError | null;
  meta: ApiMeta;
}

/** Response payload for `GET /api/v1/health`. */
export const healthResponseDataSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  db: z.enum(['up', 'down']),
  demoMode: z.boolean(),
});
export type HealthResponseData = z.infer<typeof healthResponseDataSchema>;
