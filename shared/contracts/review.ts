import { z } from 'zod';
import { idSchema, isoDateSchema, positivePageSchema } from './common';
import { planItemTypeSchema } from './plans';

export const cardItemSchema = z.object({
  id: idSchema,
  topicId: idSchema,
  front: z.string().trim().min(1),
  back: z.string().trim().min(1),
  sourcePage: positivePageSchema,
  orderIndex: z.number().int().min(0),
});
export type CardItem = z.infer<typeof cardItemSchema>;

/**
 * Client-facing quiz question schema returned by GET /api/v1/topics/:id/review.
 * Deliberately omits `answerIndex` and `explanation` prior to submission.
 */
export const quizQuestionClientSchema = z.object({
  id: idSchema,
  topicId: idSchema,
  question: z.string().trim().min(1),
  options: z.array(z.string().trim().min(1)).length(4),
  sourcePage: positivePageSchema,
  orderIndex: z.number().int().min(0),
});
export type QuizQuestionClient = z.infer<typeof quizQuestionClientSchema>;

/**
 * Server-side full quiz question schema including grading answer key and explanation.
 */
export const quizQuestionFullSchema = quizQuestionClientSchema.extend({
  answerIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().min(1),
});
export type QuizQuestionFull = z.infer<typeof quizQuestionFullSchema>;

export const llmCardItemSchema = z.object({
  front: z.string().trim().min(1),
  back: z.string().trim().min(1),
  sourcePage: positivePageSchema,
});
export type LlmCardItem = z.infer<typeof llmCardItemSchema>;

export const llmCardOutputSchema = z.object({
  cards: z.array(llmCardItemSchema).min(5),
});
export type LlmCardOutput = z.infer<typeof llmCardOutputSchema>;

export const llmQuizQuestionItemSchema = z.object({
  question: z.string().trim().min(1),
  options: z.array(z.string().trim().min(1)).length(4),
  answerIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().min(1),
  sourcePage: positivePageSchema,
});
export type LlmQuizQuestionItem = z.infer<typeof llmQuizQuestionItemSchema>;

export const llmQuizOutputSchema = z.object({
  questions: z.array(llmQuizQuestionItemSchema).length(3),
});
export type LlmQuizOutput = z.infer<typeof llmQuizOutputSchema>;

export const topicReviewDataSchema = z.object({
  topicId: idSchema,
  topicName: z.string().trim().min(1),
  mastery: z.number().min(0).max(1),
  cards: z.array(cardItemSchema).min(5),
  questions: z.array(quizQuestionClientSchema).length(3),
});
export type TopicReviewData = z.infer<typeof topicReviewDataSchema>;

export const quizAnswerInputSchema = z.object({
  questionId: idSchema,
  selectedIndex: z.number().int().min(0).max(3),
});
export type QuizAnswerInput = z.infer<typeof quizAnswerInputSchema>;

export const submitQuizAttemptRequestSchema = z
  .object({
    topicId: idSchema,
    idempotencyKey: z.string().trim().min(1).max(128),
    answers: z.array(quizAnswerInputSchema).min(1),
  })
  .refine(
    (value) =>
      new Set(value.answers.map((answer) => answer.questionId)).size ===
      value.answers.length,
    {
      message: 'answers must not contain duplicate questionId entries',
      path: ['answers'],
    },
  );
export type SubmitQuizAttemptRequest = z.infer<
  typeof submitQuizAttemptRequestSchema
>;

export const quizQuestionResultSchema = z.object({
  questionId: idSchema,
  selectedIndex: z.number().int().min(0).max(3),
  answerIndex: z.number().int().min(0).max(3),
  correct: z.boolean(),
  explanation: z.string(),
  sourcePage: positivePageSchema,
});
export type QuizQuestionResult = z.infer<typeof quizQuestionResultSchema>;

export const replanActionSchema = z.enum([
  'ADD_REVIEW',
  'REDUCE_REVIEW',
  'KEEP',
]);
export type ReplanAction = z.infer<typeof replanActionSchema>;

export const replanItemChangeSchema = z.enum(['CREATED', 'UPDATED', 'DELETED']);
export type ReplanItemChange = z.infer<typeof replanItemChangeSchema>;

export const replanChangedItemSchema = z.object({
  planItemId: idSchema,
  courseId: idSchema,
  topicId: idSchema,
  date: isoDateSchema,
  type: planItemTypeSchema,
  change: replanItemChangeSchema,
  previousMinutes: z.number().int().min(0).nullable(),
  newMinutes: z.number().int().min(0).nullable(),
  previousDate: isoDateSchema.nullable().optional(),
});
export type ReplanChangedItem = z.infer<typeof replanChangedItemSchema>;

export const replanSummarySchema = z.object({
  action: replanActionSchema,
  reason: z.string().trim().min(1),
  deltaMinutes: z.number().int(),
  changedItems: z.array(replanChangedItemSchema),
});
export type ReplanSummary = z.infer<typeof replanSummarySchema>;

export const submitQuizAttemptResponseDataSchema = z.object({
  submissionId: idSchema,
  idempotentReplay: z.boolean(),
  topicId: idSchema,
  correctCount: z.number().int().min(0),
  totalCount: z.number().int().min(1),
  accuracy: z.number().min(0).max(1),
  previousMastery: z.number().min(0).max(1),
  updatedMastery: z.number().min(0).max(1),
  results: z.array(quizQuestionResultSchema).min(1),
  replan: replanSummarySchema,
});
export type SubmitQuizAttemptResponseData = z.infer<
  typeof submitQuizAttemptResponseDataSchema
>;
