import type {
  ExtractedPage,
  LlmExtractedTopic,
  LlmMessage,
  LlmProviderContract,
} from '@review-agent/shared';
import { llmTopicExtractionOutputSchema } from '@review-agent/shared';
import { DemoFixtureMissingError, LlmSchemaValidationError } from './errors';

export const TOPIC_EXTRACTION_PROMPT_VERSION = 'topics:v1';

const MAX_PROMPT_CHARS = 24_000;

export interface TopicExtractionInput {
  courseName: string;
  fileName: string;
  pages: ExtractedPage[];
  llm: LlmProviderContract;
}

export interface TopicExtractionResult {
  topics: LlmExtractedTopic[];
  source: 'llm' | 'fallback';
}

function truncate(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function buildPageExcerpt(pages: ExtractedPage[]): string {
  const sections = pages
    .filter((page) => page.text.trim().length > 0)
    .map((page) => `[Page ${page.page}]\n${page.text.trim()}`);

  const joined = sections.join('\n\n');
  if (joined.length <= MAX_PROMPT_CHARS) {
    return joined;
  }
  return `${joined.slice(0, MAX_PROMPT_CHARS).trimEnd()}\n...[truncated]`;
}

/** Prompt for structured topic extraction (8-12 topics with 1-based source pages). */
export function buildTopicExtractionMessages(input: TopicExtractionInput): LlmMessage[] {
  const pageCount = input.pages.length;
  const system: LlmMessage = {
    role: 'system',
    content: [
      'You are an expert study assistant that extracts exam revision topics from course material.',
      'Return ONLY a JSON object with a single key "topics".',
      'Each topic object MUST have: name (string), summary (1-2 sentence string),',
      'importance (integer 1-5), difficulty (integer 1-5), minutes (integer 10-240),',
      'sourcePage (integer, the 1-based page number where the topic is covered).',
      'Extract between 8 and 12 topics. Only reference pages that exist in the material.',
      'Use the same language as the course material.',
    ].join(' '),
  };

  const user: LlmMessage = {
    role: 'user',
    content: [
      `Course: ${input.courseName}`,
      `File: ${input.fileName}`,
      `Pages: ${pageCount}`,
      '',
      buildPageExcerpt(input.pages),
    ].join('\n'),
  };

  return [system, user];
}

/** Validates LLM JSON against the frozen schema and enforces 1-based sourcePage bounds. */
export function validateExtractedTopics(raw: unknown, pageCount: number): LlmExtractedTopic[] {
  const parsed = llmTopicExtractionOutputSchema.parse(raw);
  for (const topic of parsed.topics) {
    if (topic.sourcePage < 1 || topic.sourcePage > pageCount) {
      throw new Error(
        `Topic "${topic.name}" cites sourcePage ${topic.sourcePage}, outside 1..${pageCount}`,
      );
    }
  }
  return parsed.topics;
}

const PAGE_MARKER_PATTERN = /^(?:page\s+\d+(?:\s+of\s+\d+)?|p\.?\s*\d+|\d+\s*\/\s*\d+)$/i;

function normalizeForCompare(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function findHeading(text: string, courseName: string): string | undefined {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const normalizedCourse = normalizeForCompare(courseName);
  const numbered = lines.find(
    (line) => /^(\d+(\.\d+)*[.)]?|[A-Z][.)])\s+\S/.test(line) && line.length <= 120,
  );
  if (numbered) {
    const stripped = numbered.replace(/^(\d+(\.\d+)*[.)]?|[A-Z][.)])\s+/, '').trim();
    if (stripped.length >= 3) {
      return stripped;
    }
  }

  return lines.find((line) => {
    const lower = normalizeForCompare(line);
    if (PAGE_MARKER_PATTERN.test(line) || lower === normalizedCourse) {
      return false;
    }
    return (
      line.length >= 4 &&
      line.length <= 90 &&
      !/[.!?;:,]$/.test(line) &&
      line.split(/\s+/).length <= 12
    );
  });
}

function summarizePage(text: string): string {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.replace(/\n/g, ' ').trim())
    .filter((paragraph) => paragraph.length >= 40);
  const source = paragraphs[0] ?? text.replace(/\n/g, ' ');
  return truncate(source, 240) || 'Key points from this page.';
}

/**
 * Deterministic rule-based fallback when the LLM JSON output still fails after one retry:
 * one topic per non-empty page using the page heading, capped at 12 topics.
 */
export function fallbackTopicsFromPages(
  pages: ExtractedPage[],
  pageCount: number,
  courseName: string,
): LlmExtractedTopic[] {
  const topics: LlmExtractedTopic[] = [];
  const seenNames = new Set<string>();

  for (const page of [...pages].sort((a, b) => a.page - b.page)) {
    if (page.page < 1 || page.page > pageCount) {
      continue;
    }
    const text = page.text.trim();
    if (text.length < 20) {
      continue;
    }

    const heading = findHeading(text, courseName) ?? truncate(text, 60);
    const name = truncate(heading || `${courseName} - page ${page.page}`, 120);
    const dedupeKey = normalizeForCompare(name);
    if (!name || seenNames.has(dedupeKey)) {
      continue;
    }
    seenNames.add(dedupeKey);

    topics.push({
      name,
      summary: summarizePage(text),
      importance: 3,
      difficulty: 3,
      minutes: Math.min(120, Math.max(20, Math.round(20 + text.length / 60))),
      sourcePage: page.page,
    });

    if (topics.length >= 12) {
      break;
    }
  }

  if (topics.length === 0) {
    const firstPage = pages[0]?.page ?? 1;
    topics.push({
      name: truncate(courseName || 'Course overview', 120) || 'Course overview',
      summary:
        'Topics could not be extracted automatically. Review the material and edit topics manually.',
      importance: 3,
      difficulty: 3,
      minutes: 30,
      sourcePage: Math.min(Math.max(1, firstPage), Math.max(1, pageCount)),
    });
  }

  return topics;
}

/**
 * Runs the topic extraction pipeline:
 * structured LLM call with one JSON-validation retry (inside `completeJson`);
 * if JSON/schema validation still fails (or DEMO_MODE has no fixture), falls back to
 * deterministic heading-based splitting. Transport/auth failures bubble up.
 */
export async function extractTopics(input: TopicExtractionInput): Promise<TopicExtractionResult> {
  const pageCount = input.pages.length;

  try {
    const { data } = await input.llm.completeJson(
      buildTopicExtractionMessages(input),
      (raw) => validateExtractedTopics(raw, pageCount),
      {
        promptVersion: TOPIC_EXTRACTION_PROMPT_VERSION,
        responseFormat: 'json_object',
        temperature: 0.1,
      },
    );
    return { topics: data, source: 'llm' };
  } catch (error) {
    if (error instanceof LlmSchemaValidationError || error instanceof DemoFixtureMissingError) {
      return {
        topics: fallbackTopicsFromPages(input.pages, pageCount, input.courseName),
        source: 'fallback',
      };
    }
    throw error;
  }
}
