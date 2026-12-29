import { z } from 'zod';
import {
  llmCardOutputSchema,
  llmQuizOutputSchema,
  llmTopicExtractionOutputSchema,
} from '@review-agent/shared';
import { DemoFixtureMissingError } from '../../../src/ai/errors';
import { loadDemoFixtures } from '../../../src/ai/fixtures';
import { createDemoLlmProvider } from '../../../src/ai/llm/demo';

const fixtures = loadDemoFixtures();
const provider = createDemoLlmProvider({ fixtures });

const demoQaPayloadSchema = z.object({
  answer: z.string().nullable(),
  citations: z.array(
    z.object({
      index: z.number().int().min(1).max(5),
      page: z.number().int().min(1),
      snippet: z.string().min(1),
    }),
  ),
  confidence: z.number().min(0).max(1),
  disclaimer: z.string().min(1),
});

describe('DEMO_MODE LLM provider', () => {
  it('serves fixture topics for a topics prompt without network access', async () => {
    const { data, cached } = await provider.completeJson(
      [{ role: 'user', content: 'Course: Database Systems\nFile: demo-course-1.pdf' }],
      (raw) => llmTopicExtractionOutputSchema.parse(raw),
      { promptVersion: 'topics:v1' },
    );

    expect(cached).toBe(true);
    expect(data.topics.length).toBeGreaterThanOrEqual(8);
    expect(data.topics.every((topic) => topic.sourcePage >= 1 && topic.sourcePage <= 6)).toBe(true);
  });

  it('serves fixture cards and quiz questions for the matching topic', async () => {
    const course = fixtures.courses[0];
    const topic = course.topics[0];
    const prompt = [
      { role: 'user' as const, content: `Topic: ${topic.name}\nFile: ${course.material.fileName}` },
    ];

    const { data: cards } = await provider.completeJson(
      prompt,
      (raw) => llmCardOutputSchema.parse(raw),
      { promptVersion: 'cards:v1' },
    );
    const { data: quiz } = await provider.completeJson(
      prompt,
      (raw) => llmQuizOutputSchema.parse(raw),
      { promptVersion: 'quiz:v1' },
    );

    expect(cards.cards).toHaveLength(topic.cards.length);
    expect(cards.cards[0]?.front).toBe(topic.cards[0]?.front);
    expect(quiz.questions).toHaveLength(3);
  });

  it('answers in-scope QA from fixtures and returns a NOT_FOUND payload for unknown questions', async () => {
    const course = fixtures.courses[0];
    const entry = course.qa[0];
    const hit = await provider.completeJson(
      [{ role: 'user', content: `Question: ${entry.question}\nFile: ${course.material.fileName}` }],
      (raw) => demoQaPayloadSchema.parse(raw),
      { promptVersion: 'qa:v1' },
    );

    expect(hit.data.answer).toBe(entry.answer);
    expect(hit.data.citations[0]?.page).toBe(entry.citations[0]?.page);

    const miss = await provider.completeJson(
      [
        {
          role: 'user',
          content: 'Question: What is quantum chromodynamics?\nFile: demo-course-1.pdf',
        },
      ],
      (raw) => demoQaPayloadSchema.parse(raw),
      { promptVersion: 'qa:v1' },
    );

    expect(miss.data.answer).toBeNull();
    expect(miss.data.citations).toHaveLength(0);
    expect(miss.data.confidence).toBe(0);
  });

  it('throws DemoFixtureMissingError for unknown prompt versions', async () => {
    await expect(
      provider.complete([{ role: 'user', content: 'hello' }], { promptVersion: 'unknown:v1' }),
    ).rejects.toBeInstanceOf(DemoFixtureMissingError);
  });
});
