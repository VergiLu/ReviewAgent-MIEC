import {
  llmCardOutputSchema,
  llmQuizOutputSchema,
  llmTopicExtractionOutputSchema,
} from '@review-agent/shared';
import {
  detectFixtureCourseFromMessages,
  loadDemoFixtures,
  resolveFixtureCourse,
} from '../../../src/ai/fixtures';

describe('DEMO_MODE fixtures', () => {
  const fixtures = loadDemoFixtures();

  it('ships three demo accounts with policy-compliant passwords', () => {
    expect(fixtures.demoAccounts).toHaveLength(3);
    expect(fixtures.courses).toHaveLength(2);
  });

  it('defines 8-12 valid topics per course with in-bounds page citations', () => {
    for (const course of fixtures.courses) {
      expect(course.topics.length).toBeGreaterThanOrEqual(8);
      expect(course.topics.length).toBeLessThanOrEqual(12);

      for (const topic of course.topics) {
        expect(llmTopicExtractionOutputSchema.parse({ topics: [topic] }).topics).toHaveLength(1);
        expect(
          llmCardOutputSchema.parse({ cards: topic.cards }).cards.length,
        ).toBeGreaterThanOrEqual(5);
        expect(llmQuizOutputSchema.parse({ questions: topic.questions }).questions).toHaveLength(3);
      }
    }
  });

  it('resolves a fixture course by file name, fixture key, or course name', () => {
    expect(resolveFixtureCourse(fixtures, { fileName: 'demo-course-2.pdf' }).key).toBe(
      'operating-systems',
    );
    expect(resolveFixtureCourse(fixtures, { courseName: 'Database Systems' }).key).toBe(
      'database-systems',
    );
    expect(resolveFixtureCourse(fixtures, { courseId: 'operating-systems' }).key).toBe(
      'operating-systems',
    );
    expect(resolveFixtureCourse(fixtures).key).toBe('database-systems');
  });

  it('detects the fixture course referenced by prompt messages', () => {
    const course = detectFixtureCourseFromMessages(fixtures, [
      { content: 'Extract topics from file demo-course-2.pdf' },
    ]);
    expect(course.key).toBe('operating-systems');
  });

  it('prefers the uploaded PDF to an unrelated course title in the same prompt', () => {
    const course = detectFixtureCourseFromMessages(fixtures, [
      { content: 'Course: Database Systems\nFile: demo-course-2.pdf' },
    ]);
    expect(course.key).toBe('operating-systems');
  });
});
