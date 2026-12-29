import type { ReplanInput, SchedulerExistingPlanItem } from '@review-agent/shared';
import { scheduler } from '../../../src/services/scheduler';

const today = '2026-12-31';
const tomorrow = '2027-01-01';
const secondDay = '2027-01-02';

function item(
  id: string,
  overrides: Partial<SchedulerExistingPlanItem> = {},
): SchedulerExistingPlanItem {
  return {
    id,
    courseId: 'db',
    topicId: 'index',
    date: tomorrow,
    type: 'REVIEW',
    status: 'PENDING',
    minutes: 15,
    ...overrides,
  };
}

function replan(overrides: Partial<ReplanInput>) {
  const request: ReplanInput = {
    today,
    examDate: '2027-01-10',
    dailyHours: 1,
    courseId: 'db',
    topicId: 'index',
    accuracy: 1 / 3,
    existingItems: [],
    ...overrides,
  };
  const original = structuredClone(request);
  const result = scheduler.replanForTopic(request);
  expect(request).toEqual(original);
  expect(result.reason.trim()).not.toHaveLength(0);
  return result;
}

describe('scheduler.replanForTopic — quiz accuracy below 60%', () => {
  it('adds 20 minutes tomorrow and subtracts them from the lowest-priority eligible lesson', () => {
    const result = replan({
      dailyHours: 1.5,
      topicPriorities: { joins: 1, keys: 4, queues: 0.1 },
      existingItems: [
        item('strong', { type: 'LEARN', topicId: 'keys', minutes: 40 }),
        item('weak', { type: 'LEARN', topicId: 'joins', minutes: 35 }),
        item('done', { type: 'LEARN', topicId: 'queues', status: 'DONE' }),
      ],
    });
    expect(result).toMatchObject({ action: 'ADD_REVIEW', deltaMinutes: 20 });
    expect(result.mutations).toHaveLength(2);
    expect(result.mutations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'REVIEW',
          change: 'CREATED',
          courseId: 'db',
          topicId: 'index',
          date: tomorrow,
          previousMinutes: null,
          newMinutes: 20,
        }),
        expect.objectContaining({
          type: 'LEARN',
          change: 'UPDATED',
          planItemId: 'weak',
          date: tomorrow,
          previousMinutes: 35,
          newMinutes: 15,
        }),
      ]),
    );
  });

  it('extends an existing pending review instead of creating a duplicate', () => {
    const { mutations } = replan({
      existingItems: [
        item('review'),
        item('learn', { topicId: 'joins', type: 'LEARN', minutes: 45 }),
      ],
    });
    expect(mutations).toHaveLength(2);
    expect(mutations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          planItemId: 'review',
          change: 'UPDATED',
          previousMinutes: 15,
          newMinutes: 35,
        }),
        expect.objectContaining({
          planItemId: 'learn',
          change: 'UPDATED',
          previousMinutes: 45,
          newMinutes: 25,
        }),
      ]),
    );
  });

  it('moves a short lesson intact instead of leaving a 10-minute fragment', () => {
    const result = replan({
      existingItems: [
        item('review-other', { topicId: 'locks', minutes: 30 }),
        item('short', { topicId: 'joins', type: 'LEARN', minutes: 30 }),
      ],
    });
    expect(result.mutations).toContainEqual(
      expect.objectContaining({
        change: 'UPDATED',
        planItemId: 'short',
        type: 'LEARN',
        previousDate: tomorrow,
        date: secondDay,
        previousMinutes: 30,
        newMinutes: 30,
      }),
    );
    expect(result.mutations).toContainEqual(
      expect.objectContaining({
        change: 'CREATED',
        topicId: 'index',
        type: 'REVIEW',
        date: tomorrow,
        newMinutes: 20,
      }),
    );
  });

  it('uses up to 120% only when there is no lesson to compress', () => {
    const result = replan({
      existingItems: [item('other', { courseId: 'os', topicId: 'locks', minutes: 52 })],
    });
    expect(result.mutations).toEqual([
      expect.objectContaining({
        change: 'CREATED',
        date: tomorrow,
        type: 'REVIEW',
        newMinutes: 20,
      }),
    ]);
  });

  it('counts other courses toward capacity and falls back to day two at one minute over 120%', () => {
    const result = replan({
      existingItems: [item('other', { courseId: 'os', topicId: 'locks', minutes: 53 })],
    });
    expect(result.mutations).toEqual([
      expect.objectContaining({
        change: 'CREATED',
        date: secondDay,
        type: 'REVIEW',
        newMinutes: 20,
      }),
    ]);
  });

  it('never edits completed or skipped reviews and does not overwrite their unique slots', () => {
    const result = replan({
      existingItems: [
        item('done', { status: 'DONE' }),
        item('skipped', { date: secondDay, status: 'SKIPPED' }),
      ],
    });
    expect(result).toMatchObject({ action: 'KEEP', deltaMinutes: 0, mutations: [] });
  });

  it('does not move a lesson onto an occupied slot for that topic, date and type', () => {
    const result = replan({
      existingItems: [
        item('first', { topicId: 'joins', type: 'LEARN', minutes: 30 }),
        item('other', { topicId: 'locks', minutes: 30 }),
        item('occupied', { topicId: 'joins', type: 'LEARN', date: secondDay, status: 'DONE' }),
      ],
    });
    expect(result.action).toBe('ADD_REVIEW');
    expect(result.mutations).not.toContainEqual(
      expect.objectContaining({ type: 'LEARN', topicId: 'joins', date: secondDay }),
    );
    expect(result.mutations).not.toContainEqual(
      expect.objectContaining({ planItemId: 'occupied' }),
    );
  });

  it('does not choose the exam date or extend an overloaded two-day window', () => {
    const existingItems = [
      item('full-1', { topicId: 'locks', minutes: 60, status: 'DONE' }),
      item('full-2', { topicId: 'locks', minutes: 60, date: secondDay }),
    ];
    for (const scenario of [
      { examDate: tomorrow },
      { examDate: secondDay, existingItems: existingItems.slice(0, 1) },
      { existingItems },
    ]) {
      expect(replan(scenario)).toMatchObject({ action: 'KEEP', deltaMinutes: 0, mutations: [] });
    }
  });
});

describe('scheduler.replanForTopic — stable or high quiz accuracy', () => {
  it.each([0.6, 0.72, 0.85])('does not change the plan at accuracy %s', (accuracy) => {
    expect(replan({ accuracy, existingItems: [item('review')] })).toMatchObject({
      action: 'KEEP',
      deltaMinutes: 0,
      mutations: [],
    });
  });

  it('removes only the nearest future pending review of this topic in the three-day window', () => {
    const result = replan({
      accuracy: 1,
      existingItems: [
        item('later', { date: '2027-01-03' }),
        item('completed', { status: 'DONE' }),
        item('current', { date: today }),
        item('unrelated', { topicId: 'locks' }),
        item('nearest', { date: secondDay, minutes: 20 }),
      ],
    });
    expect(result).toMatchObject({ action: 'REDUCE_REVIEW', deltaMinutes: -20 });
    expect(result.mutations).toEqual([
      expect.objectContaining({
        planItemId: 'nearest',
        change: 'DELETED',
        previousMinutes: 20,
        newMinutes: null,
      }),
    ]);
  });

  it('includes the third day in the removal window', () => {
    const result = replan({
      accuracy: 0.86,
      existingItems: [item('third', { date: '2027-01-03' })],
    });
    expect(result.mutations).toEqual([
      expect.objectContaining({ planItemId: 'third', change: 'DELETED', newMinutes: null }),
    ]);
  });

  it.each([
    [30, 15],
    [15, 10],
  ])('halves a later review of %i minutes with a ten-minute floor', (before, after) => {
    const result = replan({
      accuracy: 0.86,
      existingItems: [
        item('unavailable', { status: 'SKIPPED' }),
        item('later', { date: '2027-01-07' }),
        item('fourth', { date: '2027-01-04', minutes: before }),
      ],
    });
    expect(result).toMatchObject({ action: 'REDUCE_REVIEW', deltaMinutes: after - before });
    expect(result.mutations).toEqual([
      expect.objectContaining({
        planItemId: 'fourth',
        change: 'UPDATED',
        previousMinutes: before,
        newMinutes: after,
      }),
    ]);
  });

  it('leaves expired, completed and unrelated items untouched when no reduction is possible', () => {
    expect(
      replan({
        accuracy: 1,
        examDate: secondDay,
        existingItems: [
          item('completed', { status: 'DONE' }),
          item('other', { topicId: 'locks' }),
          item('exam', { date: secondDay }),
          item('past', { date: '2026-12-30' }),
        ],
      }),
    ).toMatchObject({ action: 'KEEP', deltaMinutes: 0, mutations: [] });
  });
});
