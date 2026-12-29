import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  llmCardItemSchema,
  llmExtractedTopicSchema,
  llmQuizQuestionItemSchema,
  positivePageSchema,
  strongPasswordSchema,
} from '@review-agent/shared';

/**
 * DEMO_MODE fixtures loader & validator (Sprint 0 / Task 0.3).
 * `seed/fixtures.json` is the single offline fallback dataset for topic extraction,
 * card/quiz generation and RAG Q&A, and doubles as the seeding source for demo data.
 */

const fixtureQaCitationSchema = z.object({
  index: z.number().int().min(1).max(5),
  page: positivePageSchema,
  snippet: z.string().trim().min(1),
});

export const fixtureQaEntrySchema = z.object({
  question: z.string().trim().min(1),
  keywords: z.array(z.string().trim().min(1)).min(1),
  answer: z.string().trim().min(1),
  citations: z.array(fixtureQaCitationSchema).min(1),
  confidence: z.number().min(0).max(1),
});

export const fixtureTopicSchema = llmExtractedTopicSchema.extend({
  cards: z.array(llmCardItemSchema).min(5),
  questions: z.array(llmQuizQuestionItemSchema).length(3),
});

export const fixtureCourseSchema = z
  .object({
    key: z.string().trim().min(1),
    name: z.string().trim().min(1),
    credits: z.number().positive(),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    material: z.object({
      fileName: z.string().trim().min(1),
      title: z.string().trim().min(1),
      pageCount: positivePageSchema,
      pages: z.array(z.string().trim().min(1)).min(1),
    }),
    topics: z.array(fixtureTopicSchema).min(1),
    qa: z.array(fixtureQaEntrySchema),
  })
  .superRefine((course, ctx) => {
    const { pageCount, pages } = course.material;

    if (pages.length !== pageCount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['material', 'pages'],
        message: `pages length (${pages.length}) must equal pageCount (${pageCount})`,
      });
    }

    const checkPage = (page: number, issuePath: (string | number)[]): void => {
      if (page < 1 || page > pageCount) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: issuePath,
          message: `sourcePage ${page} is out of bounds for pageCount ${pageCount}`,
        });
      }
    };

    course.topics.forEach((topic, topicIndex) => {
      checkPage(topic.sourcePage, ['topics', topicIndex, 'sourcePage']);
      topic.cards.forEach((card, cardIndex) => {
        checkPage(card.sourcePage, ['topics', topicIndex, 'cards', cardIndex, 'sourcePage']);
      });
      topic.questions.forEach((question, questionIndex) => {
        checkPage(question.sourcePage, [
          'topics',
          topicIndex,
          'questions',
          questionIndex,
          'sourcePage',
        ]);
      });
    });

    course.qa.forEach((entry, entryIndex) => {
      entry.citations.forEach((citation, citationIndex) => {
        checkPage(citation.page, ['qa', entryIndex, 'citations', citationIndex, 'page']);
      });
    });
  });

export const demoAccountSchema = z.object({
  email: z.string().email(),
  password: strongPasswordSchema,
  displayName: z.string().trim().min(1),
});

export const demoFixturesSchema = z.object({
  version: z.string().trim().min(1),
  demoAccounts: z.array(demoAccountSchema).min(1),
  courses: z.array(fixtureCourseSchema).min(1),
});

export type FixtureQaEntry = z.infer<typeof fixtureQaEntrySchema>;
export type FixtureTopic = z.infer<typeof fixtureTopicSchema>;
export type FixtureCourse = z.infer<typeof fixtureCourseSchema>;
export type DemoAccount = z.infer<typeof demoAccountSchema>;
export type DemoFixtures = z.infer<typeof demoFixturesSchema>;

/** Walks upwards from the current module (dev `src/ai` or bundled `dist`) to locate `seed/fixtures.json`. */
export function resolveFixturesPath(overridePath?: string): string {
  if (overridePath) {
    return path.resolve(overridePath);
  }

  let dir = __dirname;
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = path.join(dir, 'seed', 'fixtures.json');
    if (fs.existsSync(candidate)) {
      return candidate;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      break;
    }
    dir = parent;
  }

  throw new Error('Unable to locate seed/fixtures.json; set DEMO_FIXTURES_PATH to override.');
}

let cachedFixtures: DemoFixtures | undefined;

export function loadDemoFixtures(fixturesPath?: string): DemoFixtures {
  if (!fixturesPath && cachedFixtures) {
    return cachedFixtures;
  }

  const filePath = resolveFixturesPath(fixturesPath);
  const raw: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const parsed = demoFixturesSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid DEMO_MODE fixtures at ${filePath}: ${details}`);
  }

  if (!fixturesPath) {
    cachedFixtures = parsed.data;
  }
  return parsed.data;
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface FixtureCourseSelector {
  courseName?: string | null;
  fileName?: string | null;
  courseId?: string | null;
}

/**
 * Maps a database course/material to a fixture course:
 * file name match > fixture key match > course name match > first fixture course.
 */
export function resolveFixtureCourse(
  fixtures: DemoFixtures,
  selector: FixtureCourseSelector = {},
): FixtureCourse {
  const fileName = selector.fileName ? normalize(selector.fileName) : '';
  const courseName = selector.courseName ? normalize(selector.courseName) : '';
  const courseId = selector.courseId ? normalize(selector.courseId) : '';

  if (fileName) {
    const byFileName = fixtures.courses.find(
      (course) => normalize(course.material.fileName) === fileName,
    );
    if (byFileName) {
      return byFileName;
    }
  }

  if (courseId) {
    const byKey = fixtures.courses.find((course) => normalize(course.key) === courseId);
    if (byKey) {
      return byKey;
    }
  }

  if (courseName) {
    const exact = fixtures.courses.find((course) => normalize(course.name) === courseName);
    if (exact) {
      return exact;
    }
    const partial = fixtures.courses.find((course) => {
      const fixtureName = normalize(course.name);
      return fixtureName.includes(courseName) || courseName.includes(fixtureName);
    });
    if (partial) {
      return partial;
    }
  }

  return fixtures.courses[0];
}

/** Detects which fixture course a demo prompt refers to by scanning message contents. */
export function detectFixtureCourseFromMessages(
  fixtures: DemoFixtures,
  messages: Array<{ content: string }>,
): FixtureCourse {
  const haystack = normalize(messages.map((message) => message.content).join('\n'));

  // Match the material before the parent course, as in resolveFixtureCourse.
  // One course can contain both demo PDFs.
  return (
    fixtures.courses.find((course) => haystack.includes(normalize(course.material.fileName))) ??
    fixtures.courses.find((course) => haystack.includes(normalize(course.key))) ??
    fixtures.courses.find((course) => haystack.includes(normalize(course.name))) ??
    fixtures.courses[0]
  );
}

/** Detects which fixture topic a demo prompt (card/quiz generation) refers to. */
export function detectFixtureTopicFromMessages(
  course: FixtureCourse,
  messages: Array<{ content: string }>,
): FixtureTopic {
  const haystack = normalize(messages.map((message) => message.content).join('\n'));

  return (
    course.topics.find((topic) => haystack.includes(normalize(topic.name))) ?? course.topics[0]
  );
}
