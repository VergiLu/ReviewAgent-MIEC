import type {
  ScheduledPlanItemDraft,
  SchedulerCourseInput,
  SchedulerExistingPlanItem,
  SchedulerInput,
  SchedulerTopicInput,
} from '@review-agent/shared';
import { scheduler } from '../../../src/services/scheduler';

// Crossing leap day exercises calendar arithmetic without reading the system clock.
function day(offset: number): string {
  return new Date(Date.UTC(2028, 1, 28 + offset)).toISOString().slice(0, 10);
}

function course(id: string, inDays = 28, credits = 1): SchedulerCourseInput {
  return { id, name: id, examDate: day(inDays), credits };
}

function topic(id: string, overrides: Partial<SchedulerTopicInput> = {}): SchedulerTopicInput {
  return {
    id,
    name: id,
    courseId: 'db',
    minutes: 30,
    importance: 3,
    difficulty: 3,
    mastery: 0,
    ...overrides,
  };
}

function backlog(courseId: string, count: number, duration = 15): SchedulerTopicInput[] {
  return Array.from({ length: count }, (_, i) =>
    topic(courseId + i, { courseId, minutes: duration }),
  );
}

function existing(
  topicId: string,
  offset: number,
  overrides: Partial<SchedulerExistingPlanItem> = {},
): SchedulerExistingPlanItem {
  return {
    id: topicId + '_' + offset,
    courseId: 'db',
    topicId,
    type: 'LEARN',
    status: 'PENDING',
    minutes: 30,
    date: day(offset),
    ...overrides,
  };
}

function input(overrides: Partial<SchedulerInput>): SchedulerInput {
  return {
    startDate: day(0),
    horizonDays: 1,
    dailyHours: 3,
    courses: [course('db')],
    topics: [topic('index')],
    existingItems: [],
    ...overrides,
  };
}

function plan(overrides: Partial<SchedulerInput>) {
  return scheduler.generatePlan(input(overrides));
}

function minutes(items: ScheduledPlanItemDraft[]): number {
  return items.reduce((total, item) => total + item.minutes, 0);
}

function expectUnique(items: ScheduledPlanItemDraft[]) {
  const keys = items.map(({ courseId, topicId, date, type }) =>
    JSON.stringify([courseId, topicId, date, type]),
  );
  expect(new Set(keys).size).toBe(items.length);
}

function expectTwoDayCoverage(
  items: ScheduledPlanItemDraft[],
  courseId: string,
  firstDay: number,
  lastDay: number,
) {
  const slots = new Set(
    items.filter((i) => i.courseId === courseId && i.minutes >= 15).map((i) => i.date),
  );
  const gaps: string[] = [];
  for (let i = firstDay; i < lastDay; i++) {
    if (!slots.has(day(i)) && !slots.has(day(i + 1))) {
      gaps.push(courseId + ' ' + day(i) + ' to ' + day(i + 1));
    }
  }
  expect(gaps).toEqual([]);
}

describe('scheduler.generatePlan — exam calendar and spacing', () => {
  it('returns a valid empty plan with no courses', () => {
    expect(plan({ courses: [], topics: [] })).toMatchObject({
      dailyCapacityMinutes: 180,
      items: [],
      totalMinutes: 0,
    });
  });

  it('does not create work for a zero-hour day, even with an overdue task', () => {
    expect(plan({ dailyHours: 0, existingItems: [existing('index', -1)] })).toMatchObject({
      dailyCapacityMinutes: 0,
      items: [],
      totalMinutes: 0,
    });
  });

  it('schedules one learning session followed by reviews at +1, +3 and +7 across leap day', () => {
    const { items, totalMinutes } = plan({ horizonDays: 8 });
    expect(items.map((item) => [item.type, item.date])).toEqual([
      ['LEARN', '2028-02-28'],
      ['REVIEW', '2028-02-29'],
      ['REVIEW', '2028-03-02'],
      ['REVIEW', '2028-03-06'],
    ]);
    expect(items[0]?.minutes).toBe(30);
    for (const review of items.slice(1)) {
      expect(review.minutes).toBeGreaterThanOrEqual(15);
      expect(review.minutes).toBeLessThanOrEqual(20);
    }
    expect(totalMinutes).toBe(minutes(items));
  });

  it('keeps only due review work on the day before an exam, including after a missed lesson', () => {
    const { items } = plan({
      courses: [course('db', 1)],
      topics: [topic('index'), topic('joins'), topic('keys')],
      existingItems: [existing('index', -1, { status: 'DONE' }), existing('keys', -2)],
      horizonDays: 5,
    });
    expect(items.filter((item) => item.status === 'PENDING')).toEqual([
      expect.objectContaining({ topicId: 'index', date: day(0), type: 'REVIEW' }),
    ]);
  });

  it('drops stale future work after a course is deleted or its exam moves earlier', () => {
    const { items } = plan({
      courses: [course('db', 3), course('past', -1), course('today', 0)],
      topics: [
        topic('index'),
        ...backlog('past', 1),
        ...backlog('today', 1),
        ...backlog('gone', 1),
      ],
      existingItems: [
        existing('gone0', -1, { courseId: 'gone' }),
        existing('index', 4),
        existing('index', 5, { type: 'REVIEW' }),
      ],
      horizonDays: 10,
    });
    expect(items.map(({ courseId, date, type }) => [courseId, date, type])).toEqual([
      ['db', day(0), 'LEARN'],
      ['db', day(1), 'REVIEW'],
    ]);
  });

  it('retains prior DONE and does not duplicate a completed review when regenerating from history', () => {
    const learn = existing('index', -1, { status: 'DONE' });
    const review = existing('index', 0, { status: 'DONE', type: 'REVIEW', minutes: 20 });
    const { items } = plan({
      existingItems: [learn, review, existing('index', 2, { type: 'REVIEW', minutes: 15 })],
      horizonDays: 8,
    });
    expect(items).toEqual(expect.arrayContaining([learn, review]));
    expect(items.filter((i) => i.status === 'PENDING').map((i) => [i.date, i.type])).toEqual([
      [day(2), 'REVIEW'],
      [day(6), 'REVIEW'],
    ]);
    expectUnique(items);
  });

  it('keeps today’s DONE intact when the new capacity is below time already spent', () => {
    const done = existing('index', 0, { status: 'DONE', minutes: 75 });
    const { items } = plan({
      dailyHours: 0.5,
      topics: [topic('index', { minutes: 75 }), topic('joins')],
      existingItems: [done],
    });
    expect(items).toEqual([done]);
  });

  it('does not roll over a missed lesson that was subsequently completed', () => {
    const done = existing('index', -1, { status: 'DONE' });
    const { items } = plan({
      existingItems: [existing('index', -3), done],
      horizonDays: 3,
    });
    expect(items.filter((i) => i.type === 'LEARN')).toEqual([done]);
    expect(items.filter((i) => i.type === 'REVIEW').map((i) => i.date)).toEqual([day(0), day(2)]);
  });

  it('keeps an explicitly shortened review when its date coincides with a spacing reminder', () => {
    const { items } = plan({
      horizonDays: 5,
      existingItems: [
        existing('index', -3, { status: 'DONE' }),
        existing('index', 4, { type: 'REVIEW', minutes: 10 }),
      ],
    });
    expect(items.filter((i) => i.date === day(4))).toEqual([
      expect.objectContaining({ type: 'REVIEW', topicId: 'index', minutes: 10 }),
    ]);
  });

  it('continues to the next available topic if the top-ranked lesson was skipped today', () => {
    const { items } = plan({
      topics: [topic('high', { importance: 5 }), topic('other')],
      existingItems: [existing('high', 0, { status: 'SKIPPED' })],
    });
    expect(items.filter((i) => i.status === 'PENDING').map((i) => i.topicId)).toEqual(['other']);
  });
});

describe('scheduler.generatePlan — priority and competing courses', () => {
  it('orders by importance × difficulty × (1 − 0.5 × mastery), then topic id', () => {
    const { items } = plan({
      dailyHours: 0.5,
      bufferRatio: 0,
      topics: [
        topic('c', { importance: 3, difficulty: 4 }),
        topic('d', { importance: 2, difficulty: 5 }),
        topic('e', { importance: 5, difficulty: 2 }),
        topic('b', { importance: 3, difficulty: 4 }),
        topic('a', { importance: 5, difficulty: 4, mastery: 1 }),
      ],
    });
    expect(items.map((item) => item.topicId)).toEqual(['b']);
  });

  it.each([
    { dbDays: 20, credits: 2, osDays: 10, expected: 120 },
    { dbDays: 20, credits: 3, osDays: 20, expected: 180 },
    { dbDays: 10, credits: 1, osDays: 30, expected: 180 },
  ])('normalizes course budgets by credits / days, independent of topic count (%j)', (sample) => {
    const { items } = plan({
      dailyHours: 4,
      bufferRatio: 0,
      courses: [course('db', sample.dbDays, sample.credits), course('os', sample.osDays)],
      topics: [...backlog('db', 18), ...backlog('os', 60)],
    });
    expect(minutes(items.filter((item) => item.courseId === 'db'))).toBe(sample.expected);
    expect(minutes(items.filter((item) => item.courseId === 'os'))).toBe(240 - sample.expected);
  });

  it('caps either course at half the day for two imminent same-day exams despite skewed credits', () => {
    const { items } = plan({
      dailyHours: 2,
      bufferRatio: 0,
      courses: [course('db', 7, 30), course('os', 7, 1)],
      topics: [...backlog('db', 20), ...backlog('os', 20)],
    });
    for (const id of ['db', 'os']) {
      expect(minutes(items.filter((item) => item.courseId === id))).toBe(60);
    }
  });

  it('applies the 50% cap before booking preexisting reviews for two imminent courses', () => {
    const { items } = plan({
      dailyHours: 1,
      bufferRatio: 0,
      horizonDays: 2,
      courses: [course('db', 5), course('os', 5)],
      topics: [...backlog('db', 2), ...backlog('os', 1)],
      existingItems: [
        existing('db0', 0, { type: 'REVIEW', minutes: 20 }),
        existing('db1', 0, { type: 'REVIEW', minutes: 20 }),
        existing('os0', 0, { courseId: 'os', type: 'REVIEW', minutes: 20 }),
      ],
    });
    const today = items.filter((i) => i.date === day(0));
    for (const id of ['db', 'os']) {
      const spent = minutes(today.filter((i) => i.courseId === id));
      expect(spent).toBeGreaterThanOrEqual(15);
      expect(spent).toBeLessThanOrEqual(30);
    }
    expect(minutes(items)).toBe(60);
  });

  it('allows the only course with schedulable work to use more than half the day', () => {
    const { totalMinutes } = plan({
      dailyHours: 2,
      bufferRatio: 0,
      courses: [course('db', 5), course('empty', 6)],
      topics: [topic('index', { minutes: 90 })],
    });
    expect(totalMinutes).toBe(90);
  });

  it('does not count an already completed review as a competing course', () => {
    const { items } = plan({
      dailyHours: 2,
      bufferRatio: 0,
      courses: [course('db', 5), course('os', 5)],
      topics: [topic('index'), topic('locks', { courseId: 'os', minutes: 90 })],
      existingItems: [
        existing('index', -1, { status: 'DONE' }),
        existing('index', 0, { status: 'DONE', type: 'REVIEW', minutes: 15 }),
      ],
    });
    expect(minutes(items.filter((i) => i.courseId === 'os'))).toBe(90);
  });

  it('uses the buffer when a 30-minute day would otherwise starve a second upcoming course', () => {
    const { items, warnings } = plan({
      courses: [course('db', 7), course('os', 7)],
      topics: [...backlog('db', 1), ...backlog('os', 1)],
      dailyHours: 0.5,
      horizonDays: 7,
    });
    const firstTwo = items.filter((i) => i.type === 'LEARN' && i.date <= day(1));
    expect(firstTwo.map((i) => i.courseId).sort()).toEqual(['db', 'os']);
    for (const offset of [0, 1]) {
      expect(minutes(items.filter((i) => i.date === day(offset)))).toBeLessThanOrEqual(30);
    }
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('gives each still-pending course inside 14 days at least one slot per two available days', () => {
    const { items } = plan({
      courses: [course('db', 14, 0.5), course('os', 10, 30)],
      topics: [...backlog('db', 32), ...backlog('os', 32)],
      dailyHours: 1,
      bufferRatio: 0,
      horizonDays: 5,
    });
    for (const id of ['db', 'os']) expectTwoDayCoverage(items, id, 0, 4);
  });

  it.each([0, 0.2])(
    'reserves time as a later exam enters the 14-day window (buffer %s)',
    (bufferRatio) => {
      const { items } = plan({
        courses: [course('db', 14, 30), course('os', 20, 0.5)],
        topics: [...backlog('db', 8, 30), ...backlog('os', 8, 30)],
        dailyHours: 0.5,
        horizonDays: 12,
        bufferRatio,
      });
      // OS becomes eligible on day 6. Earlier +7 reviews must not block its first available turn.
      expectTwoDayCoverage(items, 'os', 6, 11);
      for (let offset = 0; offset < 12; offset++) {
        expect(minutes(items.filter((i) => i.date === day(offset)))).toBeLessThanOrEqual(30);
      }
    },
  );

  it('looks ahead when four courses compete for space around a full day of reviews', () => {
    const exams = [9, 11, 13, 15];
    const courses = exams.map((days, index) => course('c' + index, days));
    const { items } = plan({
      courses,
      topics: courses.flatMap(({ id }) => backlog(id, 8, 30)),
      dailyHours: 1.5,
      horizonDays: 12,
      bufferRatio: 0,
    });
    // A saturated +7 review day can also block the previous day's LEARN +1 reservation.
    exams.forEach((exam, i) => {
      expectTwoDayCoverage(items, 'c' + i, Math.max(0, exam - 14), Math.min(11, exam - 2));
    });
    for (let offset = 0; offset < 12; offset++) {
      expect(minutes(items.filter((i) => i.date === day(offset)))).toBeLessThanOrEqual(90);
    }
  });
});

describe('scheduler.generatePlan — capacity, rollover and repeatability', () => {
  it.each([
    { dailyHours: 2.5, bufferRatio: undefined, capacity: 150, budget: 120 },
    { dailyHours: 2, bufferRatio: 0.5, capacity: 120, budget: 60 },
    { dailyHours: 1.999, bufferRatio: 0, capacity: 120, budget: 120 },
  ])('uses rounded daily minutes and the normal buffer (%j)', (sample) => {
    const result = plan({
      dailyHours: sample.dailyHours,
      bufferRatio: sample.bufferRatio,
      topics: backlog('db', 15),
    });
    expect(result.dailyCapacityMinutes).toBe(sample.capacity);
    expect(minutes(result.items)).toBe(sample.budget);
  });

  it('spends the buffer for an urgent lesson and warns without exceeding normal capacity', () => {
    const { totalMinutes, warnings } = plan({
      courses: [course('db', 2)],
      dailyHours: 1,
      topics: [topic('index', { minutes: 60, importance: 5, difficulty: 5 })],
    });
    expect(totalMinutes).toBe(60);
    expect(warnings.length).toBeGreaterThan(0);
  });

  it('rolls three missed days into the 120% allowance without also stacking new lessons', () => {
    const { items } = plan({
      dailyHours: 1.25,
      topics: [topic('a'), topic('b'), topic('c'), topic('fresh')],
      existingItems: [existing('a', -3), existing('b', -2), existing('c', -1)],
    });
    expect(minutes(items)).toBe(90);
    expect(items.map((i) => i.topicId).sort()).toEqual(['a', 'b', 'c']);
    expect(items.every((i) => i.date === day(0) && i.type === 'LEARN')).toBe(true);
    expectUnique(items);
  });

  it('protects a missed pre-exam review and chooses higher-priority lessons under overload', () => {
    const { items } = plan({
      dailyHours: 1,
      courses: [course('db', 3)],
      topics: [
        topic('done'),
        topic('low', { importance: 1, minutes: 45 }),
        topic('high', { importance: 5, minutes: 45 }),
      ],
      existingItems: [
        existing('done', -4, { status: 'DONE' }),
        existing('done', -1, { type: 'REVIEW', minutes: 20 }),
        existing('low', -2, { minutes: 45 }),
        existing('high', -2, { minutes: 45 }),
      ],
    });
    const today = items.filter((item) => item.date === day(0));
    expect(today).toContainEqual(
      expect.objectContaining({ type: 'REVIEW', topicId: 'done', minutes: 20 }),
    );
    expect(today).toContainEqual(
      expect.objectContaining({ type: 'LEARN', topicId: 'high', minutes: 45 }),
    );
    expect(minutes(today)).toBeLessThanOrEqual(72);
  });

  it('does not unlock 120% for skipped history or still-future pending work', () => {
    const { items } = plan({
      dailyHours: 1.25,
      bufferRatio: 0,
      topics: backlog('db', 12),
      existingItems: [
        existing('db0', -1, { status: 'SKIPPED', minutes: 15 }),
        existing('db1', 2, { minutes: 15 }),
      ],
    });
    expect(minutes(items)).toBe(75);
  });

  it('keeps a missed lesson from expanding the regular capacity of later days', () => {
    const { items } = plan({
      dailyHours: 1.25,
      bufferRatio: 0,
      horizonDays: 5,
      topics: [...backlog('db', 40), topic('missed', { minutes: 90, importance: 5 })],
      existingItems: [existing('missed', -1, { minutes: 90 })],
    });
    expect(items).toContainEqual(
      expect.objectContaining({ date: day(0), type: 'LEARN', topicId: 'missed', minutes: 90 }),
    );
    for (let offset = 1; offset < 5; offset++) {
      const elapsed = minutes(items.filter((i) => i.date === day(offset)));
      expect(elapsed).toBeGreaterThan(0);
      expect(elapsed).toBeLessThanOrEqual(75);
    }
  });

  it('is independent of input order, preserves inputs and avoids duplicate work across the horizon', () => {
    const request = input({
      horizonDays: 12,
      courses: [course('db', 9), course('os', 11)],
      topics: [...backlog('db', 10), ...backlog('os', 10)],
      existingItems: [
        existing('db0', 0, { type: 'LEARN', minutes: 15 }),
        existing('os0', 1, { courseId: 'os', type: 'REVIEW', minutes: 15 }),
      ],
    });
    const original = structuredClone(request);
    const result = scheduler.generatePlan(request);
    expect(request).toEqual(original);
    expect(scheduler.generatePlan(request)).toEqual(result);
    expect(
      scheduler.generatePlan({
        ...request,
        courses: [...request.courses].reverse(),
        topics: [...request.topics].reverse(),
        existingItems: [...request.existingItems].reverse(),
      }),
    ).toEqual(result);
    expectUnique(result.items);
    expect(result.totalMinutes).toBe(minutes(result.items));
    expect(result.totalMinutes).toBeGreaterThan(0);
    for (const item of result.items) {
      expect(Number.isInteger(item.minutes)).toBe(true);
      expect(item.minutes).toBeGreaterThan(0);
      expect(item.date >= day(0)).toBe(true);
      const exam = item.courseId === 'db' ? 9 : 11;
      expect(item.date < day(item.type === 'LEARN' ? exam - 1 : exam)).toBe(true);
    }
    for (let offset = 0; offset < 12; offset++) {
      expect(minutes(result.items.filter((i) => i.date === day(offset)))).toBeLessThanOrEqual(180);
    }
  });
});
