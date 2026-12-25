import { z } from 'zod';
import {
  idSchema,
  isoDateTimeSchema,
  positivePageSchema,
} from './common';

/** Origin of a course topic matching Prisma `TopicSourceType`. */
export const topicSourceTypeSchema = z.enum(['AI_EXTRACTED', 'MANUAL']);
export type TopicSourceType = z.infer<typeof topicSourceTypeSchema>;

/** Course topic representation returned by topic list, manual create, and course detail endpoints. */
export const topicItemSchema = z.object({
  id: idSchema,
  courseId: idSchema,
  materialId: idSchema.nullable(),
  name: z.string().min(1),
  summary: z.string(),
  importance: z.number().int().min(1).max(5),
  difficulty: z.number().int().min(1).max(5),
  minutes: z.number().int().min(10).max(240),
  sourcePage: positivePageSchema.nullable(),
  sourceType: topicSourceTypeSchema,
  mastery: z.number().min(0).max(1),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type TopicItem = z.infer<typeof topicItemSchema>;

/** Response payload for `GET /api/v1/courses/:id/topics`. */
export const topicListDataSchema = z.object({
  topics: z.array(topicItemSchema),
});
export type TopicListData = z.infer<typeof topicListDataSchema>;

/** Request body for manual fallback topic creation (`POST /api/v1/courses/:id/topics`). */
export const createManualTopicRequestSchema = z.object({
  name: z.string().trim().min(1, 'Topic name is required').max(120),
  summary: z.string().trim().max(1000).optional(),
  importance: z.number().int().min(1).max(5),
  difficulty: z.number().int().min(1).max(5),
  minutes: z.number().int().min(10).max(240),
  sourcePage: positivePageSchema.nullable().optional(),
});
export type CreateManualTopicRequest = z.infer<
  typeof createManualTopicRequestSchema
>;

/** Optional request body for `POST /api/v1/courses/:id/topics/regenerate`. */
export const regenerateTopicsRequestSchema = z
  .object({
    materialId: idSchema.optional(),
  })
  .optional();
export type RegenerateTopicsRequest = z.infer<
  typeof regenerateTopicsRequestSchema
>;

/** Response payload for `POST /api/v1/courses/:id/topics/regenerate` (HTTP 202). */
export const regenerateTopicsResponseDataSchema = z.object({
  jobId: idSchema,
  status: z.literal('PENDING'),
});
export type RegenerateTopicsResponseData = z.infer<
  typeof regenerateTopicsResponseDataSchema
>;

/**
 * Single structured topic returned by the LLM extraction pipeline.
 * `sourcePage` is strictly 1-based and must be validated <= `material.pageCount`.
 */
export const llmExtractedTopicSchema = z.object({
  name: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(1000),
  importance: z.number().int().min(1).max(5),
  difficulty: z.number().int().min(1).max(5),
  minutes: z.number().int().min(10).max(240),
  sourcePage: positivePageSchema,
});
export type LlmExtractedTopic = z.infer<typeof llmExtractedTopicSchema>;

/**
 * Structured LLM output schema for topic extraction.
 * Prompt targets 8-12 topics for standard decks; schema permits 1-20 for short handouts.
 */
export const llmTopicExtractionOutputSchema = z.object({
  topics: z.array(llmExtractedTopicSchema).min(1).max(20),
});
export type LlmTopicExtractionOutput = z.infer<
  typeof llmTopicExtractionOutputSchema
>;
