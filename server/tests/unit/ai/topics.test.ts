import type { ExtractedPage, LlmProviderContract } from '@review-agent/shared';
import { LlmRequestError, LlmSchemaValidationError } from '../../../src/ai/errors';
import { loadDemoFixtures } from '../../../src/ai/fixtures';
import { createDemoLlmProvider } from '../../../src/ai/llm/demo';
import {
  buildTopicExtractionMessages,
  extractTopics,
  fallbackTopicsFromPages,
} from '../../../src/ai/topics';

const fixtures = loadDemoFixtures();
const demoCourse = fixtures.courses[0];
const demoPages: ExtractedPage[] = demoCourse.material.pages.map((text, index) => ({
  page: index + 1,
  text,
  charCount: text.length,
}));

describe('topic extraction prompt', () => {
  it('includes course, file and page-marked excerpts', () => {
    const messages = buildTopicExtractionMessages({
      courseName: 'Database Systems',
      fileName: 'demo-course-1.pdf',
      pages: demoPages,
      llm: createDemoLlmProvider({ fixtures }),
    });

    expect(messages).toHaveLength(2);
    expect(messages[0].content).toContain('8 and 12 topics');
    expect(messages[1].content).toContain('Course: Database Systems');
    expect(messages[1].content).toContain('[Page 1]');
    expect(messages[1].content).toContain('[Page 6]');
  });
});

describe('extractTopics', () => {
  it('uses DEMO_MODE fixtures in demo mode (8 topics, 1-based source pages)', async () => {
    const result = await extractTopics({
      courseName: 'Database Systems',
      fileName: 'demo-course-1.pdf',
      pages: demoPages,
      llm: createDemoLlmProvider({ fixtures }),
    });

    expect(result.source).toBe('llm');
    expect(result.topics).toHaveLength(8);
    expect(result.topics[0]?.name).toBe('Relational Model and SQL Joins');
    expect(result.topics.every((topic) => topic.sourcePage >= 1 && topic.sourcePage <= 6)).toBe(
      true,
    );
  });

  it('falls back to heading-based splitting when fixture sourcePages exceed the actual page count', async () => {
    const result = await extractTopics({
      courseName: 'Some Other Course',
      fileName: 'demo-course-1.pdf',
      pages: demoPages.slice(0, 2),
      llm: createDemoLlmProvider({ fixtures }),
    });

    expect(result.source).toBe('fallback');
    expect(result.topics).toHaveLength(2);
    expect(result.topics.map((topic) => topic.sourcePage)).toEqual([1, 2]);
    expect(result.topics[0]?.name).toBe('Relational Model and SQL Joins');
  });

  it('falls back to heading-based splitting after a schema validation failure', async () => {
    const failingLlm: LlmProviderContract = {
      providerName: 'fake',
      defaultModel: 'fake-model',
      complete: async () => {
        throw new LlmSchemaValidationError('invalid JSON');
      },
      completeJson: async () => {
        throw new LlmSchemaValidationError('invalid JSON');
      },
    };

    const result = await extractTopics({
      courseName: 'Database Systems',
      fileName: 'demo-course-1.pdf',
      pages: demoPages,
      llm: failingLlm,
    });

    expect(result.source).toBe('fallback');
    expect(result.topics.length).toBeGreaterThanOrEqual(1);
    expect(result.topics.every((topic) => topic.sourcePage >= 1 && topic.sourcePage <= 6)).toBe(
      true,
    );
  });

  it('propagates transport failures (LlmRequestError) instead of silently falling back', async () => {
    const failingLlm: LlmProviderContract = {
      providerName: 'fake',
      defaultModel: 'fake-model',
      complete: async () => {
        throw new LlmRequestError('upstream 503', 503);
      },
      completeJson: async () => {
        throw new LlmRequestError('upstream 503', 503);
      },
    };

    await expect(
      extractTopics({
        courseName: 'Database Systems',
        fileName: 'demo-course-1.pdf',
        pages: demoPages,
        llm: failingLlm,
      }),
    ).rejects.toBeInstanceOf(LlmRequestError);
  });
});

describe('fallbackTopicsFromPages', () => {
  it('produces one deterministic topic per page from headings, capped at 12', () => {
    const pages: ExtractedPage[] = Array.from({ length: 14 }, (_, index) => {
      const text = `${index + 1}. Topic Number ${index + 1}\nThis page explains topic number ${index + 1} with enough words to be a valid summary.`;
      return { page: index + 1, text, charCount: text.length };
    });

    const topics = fallbackTopicsFromPages(pages, pages.length, 'Test Course');

    expect(topics).toHaveLength(12);
    expect(topics[0]).toMatchObject({
      name: 'Topic Number 1',
      sourcePage: 1,
      importance: 3,
      difficulty: 3,
    });
    expect(topics.every((topic) => topic.minutes >= 20 && topic.minutes <= 120)).toBe(true);
  });

  it('returns a single course overview topic when every page is empty', () => {
    const topics = fallbackTopicsFromPages(
      [{ page: 1, text: '   ', charCount: 0 }],
      1,
      'Empty Course',
    );
    expect(topics).toHaveLength(1);
    expect(topics[0]).toMatchObject({ name: 'Empty Course', sourcePage: 1 });
  });
});
