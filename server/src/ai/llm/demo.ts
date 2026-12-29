import type {
  LlmCompletionOptions,
  LlmCompletionResult,
  LlmMessage,
  LlmProviderContract,
} from '@review-agent/shared';
import { RAG_DEFAULTS } from '@review-agent/shared';
import { DemoFixtureMissingError, LlmSchemaValidationError } from '../errors';
import {
  detectFixtureCourseFromMessages,
  detectFixtureTopicFromMessages,
  type DemoFixtures,
  type FixtureCourse,
} from '../fixtures';
import { parseJsonContent } from '../json';

export type DemoPromptTask = 'topics' | 'cards' | 'quiz' | 'qa';

/**
 * Prompt versions follow the `${task}:${version}` convention from the contract
 * (e.g. `topics:v1`, `cards:v1`, `quiz:v1`, `qa:v1`) so DEMO_MODE can resolve the
 * matching fixture without calling any external API.
 */
export function detectDemoTask(promptVersion: string | undefined): DemoPromptTask | undefined {
  if (!promptVersion) {
    return undefined;
  }
  const normalized = promptVersion.trim().toLowerCase();
  if (normalized.startsWith('topics')) {
    return 'topics';
  }
  if (normalized.startsWith('cards')) {
    return 'cards';
  }
  if (normalized.startsWith('quiz')) {
    return 'quiz';
  }
  if (normalized.startsWith('qa') || normalized.startsWith('ask')) {
    return 'qa';
  }
  return undefined;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function buildQaPayload(course: FixtureCourse, messages: LlmMessage[]): unknown {
  const haystack = normalize(messages.map((message) => message.content).join('\n'));

  let bestEntry = course.qa[0];
  let bestScore = 0;
  for (const entry of course.qa) {
    const question = normalize(entry.question);
    const keywordHits = entry.keywords.filter((keyword) =>
      haystack.includes(normalize(keyword)),
    ).length;
    const questionHit = question.length > 0 && haystack.includes(question) ? 1 : 0;
    const score = keywordHits * 2 + questionHit;
    if (score > bestScore) {
      bestScore = score;
      bestEntry = entry;
    }
  }

  if (bestEntry && bestScore > 0) {
    return {
      answer: bestEntry.answer,
      citations: bestEntry.citations,
      confidence: bestEntry.confidence,
      disclaimer: RAG_DEFAULTS.DISCLAIMER_TEXT,
    };
  }

  return {
    answer: null,
    citations: [],
    confidence: 0,
    disclaimer: RAG_DEFAULTS.DISCLAIMER_TEXT,
  };
}

function buildDemoPayload(
  fixtures: DemoFixtures,
  messages: LlmMessage[],
  options: LlmCompletionOptions,
): unknown {
  const task = detectDemoTask(options.promptVersion);
  if (!task) {
    throw new DemoFixtureMissingError(
      `DEMO_MODE has no fixture route for promptVersion "${options.promptVersion ?? 'undefined'}"`,
    );
  }

  const course = detectFixtureCourseFromMessages(fixtures, messages);

  switch (task) {
    case 'topics':
      return {
        topics: course.topics.map((topic) => ({
          name: topic.name,
          summary: topic.summary,
          importance: topic.importance,
          difficulty: topic.difficulty,
          minutes: topic.minutes,
          sourcePage: topic.sourcePage,
        })),
      };
    case 'cards': {
      const topic = detectFixtureTopicFromMessages(course, messages);
      return { cards: topic.cards };
    }
    case 'quiz': {
      const topic = detectFixtureTopicFromMessages(course, messages);
      return { questions: topic.questions };
    }
    case 'qa':
      return buildQaPayload(course, messages);
    default: {
      const exhaustive: never = task;
      throw new DemoFixtureMissingError(`Unhandled DEMO_MODE task: ${String(exhaustive)}`);
    }
  }
}

export interface DemoLlmProviderConfig {
  fixtures: DemoFixtures;
  model?: string;
}

/**
 * Offline DEMO_MODE LLM provider: serves pre-generated topics, cards, quiz questions
 * and cited Q&A straight from `seed/fixtures.json`.
 */
export function createDemoLlmProvider(config: DemoLlmProviderConfig): LlmProviderContract {
  const { fixtures } = config;
  const defaultModel = config.model ?? 'demo-fixtures';

  async function complete(
    messages: LlmMessage[],
    options: LlmCompletionOptions = {},
  ): Promise<LlmCompletionResult> {
    const payload = buildDemoPayload(fixtures, messages, options);
    const content = typeof payload === 'string' ? payload : JSON.stringify(payload);
    return { content, model: options.model ?? defaultModel, cached: true };
  }

  async function completeJson<T>(
    messages: LlmMessage[],
    validate: (raw: unknown) => T,
    options: LlmCompletionOptions = {},
  ): Promise<{ data: T; model: string; cached?: boolean }> {
    const completion = await complete(messages, { ...options, responseFormat: 'json_object' });
    const parsed = parseJsonContent(completion.content);
    try {
      return { data: validate(parsed), model: completion.model, cached: true };
    } catch (error) {
      throw new LlmSchemaValidationError('DEMO_MODE fixture output failed schema validation', {
        cause: error,
      });
    }
  }

  return {
    providerName: 'demo-fixtures',
    defaultModel,
    complete,
    completeJson,
  };
}
