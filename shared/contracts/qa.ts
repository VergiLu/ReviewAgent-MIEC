import { z } from 'zod';
import { idSchema, positivePageSchema } from './common';

export const RAG_DEFAULTS = {
  TOP_K: 5,
  DEFAULT_SIMILARITY_THRESHOLD: 0.35,
  DISCLAIMER_TEXT: '学习辅助，不用于实时考试；所有回答均基于你上传的课程资料。',
} as const;

export const citationSchema = z.object({
  index: z.number().int().min(1).max(RAG_DEFAULTS.TOP_K),
  materialId: idSchema,
  page: positivePageSchema,
  snippet: z.string().trim().min(1),
});
export type Citation = z.infer<typeof citationSchema>;

export const askCourseRequestSchema = z.object({
  question: z.string().trim().min(1).max(500),
});
export type AskCourseRequest = z.infer<typeof askCourseRequestSchema>;

export const askCourseHitDataSchema = z.object({
  answer: z.string().trim().min(1),
  citations: z.array(citationSchema).min(1),
  confidence: z.number().min(0).max(1),
  disclaimer: z.string().trim().min(1),
});
export type AskCourseHitData = z.infer<typeof askCourseHitDataSchema>;

export const askCourseNotFoundDataSchema = z.object({
  answer: z.null(),
  citations: z.array(citationSchema).max(0),
  confidence: z.number().min(0).max(1),
  disclaimer: z.string().trim().min(1),
});
export type AskCourseNotFoundData = z.infer<typeof askCourseNotFoundDataSchema>;

export const askCourseDataSchema = z.union([
  askCourseHitDataSchema,
  askCourseNotFoundDataSchema,
]);
export type AskCourseData = z.infer<typeof askCourseDataSchema>;
