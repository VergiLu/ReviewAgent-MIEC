import type { PlanItemStatus, PlanItemType } from './plans';
import type { Citation } from './qa';
import type {
  ReplanAction,
  ReplanItemChange,
  ReplanSummary,
} from './review';

/**
 * Internal B <-> C service contracts frozen in Sprint 0.1 (sprint-0-contract.md §5).
 * Shared safely across server (Node.js) and mobile (React Native / Expo) without Node-only globals.
 */

// ---------------------------------------------------------------------------
// 1. Mastery & Dynamic Replanning Service (Implemented by B, called by C)
// ---------------------------------------------------------------------------

export interface GradedAttemptInput {
  questionId: string;
  selectedIndex: number;
  correct: boolean;
}

export interface RecordAndReplanInput {
  userId: string;
  topicId: string;
  /** Client-generated idempotency key preventing duplicate attempts & double replanning */
  idempotencyKey: string;
  /** Calendar date (YYYY-MM-DD) representing the user's current day */
  today: string;
  correctCount: number;
  totalCount: number;
  /** Normalized quiz accuracy in [0.0, 1.0] */
  accuracy: number;
  gradedAttempts: GradedAttemptInput[];
}

export interface RecordAndReplanResult {
  submissionId: string;
  idempotentReplay: boolean;
  topicId: string;
  correctCount: number;
  totalCount: number;
  accuracy: number;
  previousMastery: number;
  updatedMastery: number;
  /** Persisted attempts (allows caller to reconstruct results on idempotentReplay) */
  attempts: GradedAttemptInput[];
  replan: ReplanSummary;
}

export interface MasteryServiceContract {
  recordAndReplan(input: RecordAndReplanInput): Promise<RecordAndReplanResult>;
}

// ---------------------------------------------------------------------------
// 2. Deterministic Pure-Function Scheduler Engine (Implemented & unit-tested by B)
// ---------------------------------------------------------------------------

export interface SchedulerCourseInput {
  id: string;
  name: string;
  /** Exam calendar date YYYY-MM-DD */
  examDate: string;
  credits: number;
}

export interface SchedulerTopicInput {
  id: string;
  courseId: string;
  name: string;
  /** 1..5 */
  importance: number;
  /** 1..5 */
  difficulty: number;
  /** Estimated learning duration in minutes */
  minutes: number;
  /** Normalized mastery score in [0.0, 1.0] */
  mastery: number;
}

export interface SchedulerExistingPlanItem {
  id?: string;
  courseId: string;
  topicId: string;
  /** Pure calendar date YYYY-MM-DD */
  date: string;
  minutes: number;
  type: PlanItemType;
  status: PlanItemStatus;
}

export interface SchedulerInput {
  /** Base planning date YYYY-MM-DD */
  startDate: string;
  /** Planning window length in days */
  horizonDays: number;
  /** Daily available study hours (e.g. 3.0) */
  dailyHours: number;
  /** Daily buffer ratio in [0, 0.5]; defaults to SCHEDULER_CONSTANTS.DEFAULT_BUFFER_RATIO */
  bufferRatio?: number;
  courses: SchedulerCourseInput[];
  topics: SchedulerTopicInput[];
  /** Existing items; DONE items are preserved verbatim and past PENDING items may roll over <= 120% capacity */
  existingItems: SchedulerExistingPlanItem[];
}

export interface ScheduledPlanItemDraft {
  courseId: string;
  topicId: string;
  /** Calendar date YYYY-MM-DD, strictly before the course's examDate */
  date: string;
  minutes: number;
  type: PlanItemType;
  status: PlanItemStatus;
}

export interface SchedulerOutput {
  dailyCapacityMinutes: number;
  totalMinutes: number;
  items: ScheduledPlanItemDraft[];
  warnings: string[];
}

export interface ReplanInput {
  /** Current calendar date YYYY-MM-DD */
  today: string;
  /** Daily available study hours */
  dailyHours: number;
  topicId: string;
  courseId: string;
  /** Exam calendar date YYYY-MM-DD */
  examDate: string;
  /** Quiz accuracy in [0.0, 1.0] */
  accuracy: number;
  /** Existing plan items across courses for capacity & lowest-priority LEARN adjustment */
  existingItems: SchedulerExistingPlanItem[];
  /** Optional deterministic topic priority weights for selecting lowest-priority LEARN items */
  topicPriorities?: Record<string, number>;
}

export interface ReplanItemMutation {
  /** Present for UPDATED and DELETED; omitted for CREATED */
  planItemId?: string;
  courseId: string;
  topicId: string;
  date: string;
  minutes: number;
  type: PlanItemType;
  change: ReplanItemChange;
  previousMinutes: number | null;
  newMinutes: number | null;
  previousDate?: string | null;
}

export interface ReplanOutput {
  action: ReplanAction;
  reason: string;
  deltaMinutes: number;
  mutations: ReplanItemMutation[];
}

export interface SchedulerServiceContract {
  generatePlan(input: SchedulerInput): SchedulerOutput;
  replanForTopic(input: ReplanInput): ReplanOutput;
}

// ---------------------------------------------------------------------------
// 3. PDF Extraction, Chunking & Citation Verification (Implemented by C)
// ---------------------------------------------------------------------------

export interface ExtractedPage {
  /** Strictly 1-based page number extracted via pdfjs-dist */
  page: number;
  text: string;
  charCount: number;
}

export interface PdfExtractionContract {
  /**
   * Extracts per-page text with strictly 1-based page numbers.
   * Accepts Uint8Array (Node.js Buffer is assignable to Uint8Array).
   */
  extractPages(buffer: Uint8Array): Promise<ExtractedPage[]>;
}

export interface ChunkingOptions {
  /** Target minimum tokens per chunk (default 500) */
  minTokens?: number;
  /** Target maximum tokens per chunk (default 800) */
  maxTokens?: number;
  /** Overlap tokens between consecutive chunks (default 100) */
  overlapTokens?: number;
  /** Minimum character count to treat a page as non-empty (default 20) */
  minPageChars?: number;
}

export interface PageChunk {
  materialId: string;
  /** Strictly 1-based page number */
  page: number;
  chunkIndex: number;
  text: string;
  tokenCount: number;
}

export interface ChunkingContract {
  chunkPages(
    pages: ExtractedPage[],
    materialId: string,
    options?: ChunkingOptions,
  ): PageChunk[];
}

export interface CitationCheckResult {
  valid: boolean;
  /** Bracketed citation indices `[n]` referenced in the answer without a matching citation entry */
  invalidIndices: number[];
  /** Citations whose page is < 1, exceeds maxPageByMaterial[materialId], or references an unknown material */
  outOfBoundsCitations: Citation[];
  errors: string[];
}

export interface CitationVerifierContract {
  verifyCitations(
    answer: string,
    citations: Citation[],
    maxPageByMaterial: Record<string, number>,
  ): CitationCheckResult;
}

// ---------------------------------------------------------------------------
// 4. Decoupled LLM & Embedding Providers (FIX-5, implemented by C)
// ---------------------------------------------------------------------------

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmCompletionOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  responseFormat?: 'text' | 'json_object';
  /** Prompt version identifier used for persistent LlmCache keying */
  promptVersion?: string;
  timeoutMs?: number;
}

export interface LlmCompletionResult {
  content: string;
  model: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  cached?: boolean;
}

export interface LlmProviderContract {
  readonly providerName: string;
  readonly defaultModel: string;
  complete(
    messages: LlmMessage[],
    options?: LlmCompletionOptions,
  ): Promise<LlmCompletionResult>;
  completeJson<T>(
    messages: LlmMessage[],
    validate: (raw: unknown) => T,
    options?: LlmCompletionOptions,
  ): Promise<{ data: T; model: string; cached?: boolean }>;
}

export interface EmbeddingResult {
  embeddings: number[][];
  model: string;
  dimensions: number;
}

export interface EmbeddingProviderContract {
  readonly providerName: string;
  readonly model: string;
  /** Vector dimension enforced on both chunk ingestion and query retrieval */
  readonly dimensions: number;
  embed(texts: string[]): Promise<EmbeddingResult>;
  embedOne(text: string): Promise<number[]>;
}
