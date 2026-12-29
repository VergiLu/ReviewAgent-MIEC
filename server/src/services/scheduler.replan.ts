import {
  SCHEDULER_CONSTANTS as rules,
  type ReplanInput,
  type ReplanItemMutation,
  type ReplanOutput,
  type SchedulerExistingPlanItem as Item,
} from '@review-agent/shared';
import { compareIds, dateString, dayNumber } from './scheduler.calendar';

const EXTRA = rules.REPLAN_EXTRA_REVIEW_MINUTES;
const REVIEW_WINDOW = 3;

function keep(reason: string): ReplanOutput {
  return { action: 'KEEP', reason, deltaMinutes: 0, mutations: [] };
}

function change(item: Item, minutes: number | null, date = item.date): ReplanItemMutation {
  return {
    planItemId: item.id,
    courseId: item.courseId,
    topicId: item.topicId,
    type: item.type,
    date,
    minutes: minutes ?? item.minutes,
    change: minutes === null ? 'DELETED' : 'UPDATED',
    previousMinutes: item.minutes,
    newMinutes: minutes,
    ...(item.date !== date && { previousDate: item.date }),
  };
}

function isTargetReview(input: ReplanInput, item: Item): boolean {
  return (
    item.courseId === input.courseId && item.topicId === input.topicId && item.type === 'REVIEW'
  );
}

function reduceReview(input: ReplanInput, today: number): ReplanOutput {
  const next = input.existingItems
    .filter(
      (item) =>
        isTargetReview(input, item) &&
        item.status === 'PENDING' &&
        item.date > input.today &&
        item.date < input.examDate,
    )
    .sort((a, b) => compareIds(a.date, b.date))[0];
  if (!next) return keep('No pending review before the exam.');

  const remove = dayNumber(next.date) <= today + REVIEW_WINDOW;
  const minutes = remove ? null : Math.max(10, Math.round(next.minutes / 2));
  if (minutes !== null && minutes >= next.minutes)
    return keep('Review is already at minimum duration.');
  return {
    action: 'REDUCE_REVIEW',
    reason: remove
      ? 'High accuracy: skip the next review.'
      : 'High accuracy: shorten the next review.',
    deltaMinutes: (minutes ?? 0) - next.minutes,
    mutations: [change(next, minutes)],
  };
}

function load(items: Item[], date: string): number {
  return items.reduce(
    (total, item) =>
      item.date === date && item.status !== 'SKIPPED' ? total + item.minutes : total,
    0,
  );
}

// Move a short lesson intact. Only the target course's exam is known to this contract.
function deferLesson(
  input: ReplanInput,
  lesson: Item,
  today: number,
  capacity: number,
): ReplanItemMutation | undefined {
  if (lesson.courseId !== input.courseId) return undefined;
  for (let day = dayNumber(lesson.date) + 1; day <= today + REVIEW_WINDOW; day++) {
    if (dateString(day + 1) >= input.examDate) break;
    const date = dateString(day);
    const occupied = input.existingItems.some(
      (item) =>
        item.courseId === lesson.courseId &&
        item.topicId === lesson.topicId &&
        item.date === date &&
        item.type === 'LEARN',
    );
    if (!occupied && load(input.existingItems, date) + lesson.minutes <= capacity) {
      return change(lesson, lesson.minutes, date);
    }
  }
  return undefined;
}

/** Return a proposed change set. The caller assigns ids and commits it atomically. */
export function replanForTopic(input: ReplanInput): ReplanOutput {
  const today = dayNumber(input.today);
  if (input.accuracy > rules.MASTERY_HIGH_THRESHOLD) return reduceReview(input, today);
  if (input.accuracy >= rules.MASTERY_LOW_THRESHOLD)
    return keep('Accuracy is within the target range.');

  const capacity = Math.round(input.dailyHours * 60);
  const reserve = Math.floor(capacity * rules.MAX_ROLLOVER_CAPACITY_RATIO);
  const priority = (item: Item) => input.topicPriorities?.[item.topicId] ?? 0;

  for (let offset = 1; offset <= rules.REPLAN_WINDOW_DAYS; offset++) {
    const date = dateString(today + offset);
    if (date >= input.examDate) break;

    const items = input.existingItems.filter((item) => item.date === date);
    const review = items.find((item) => isTargetReview(input, item));
    if (review && review.status !== 'PENDING') continue;

    const lessons = items
      .filter((item) => item.type === 'LEARN' && item.status === 'PENDING')
      .sort(
        (a, b) =>
          priority(a) - priority(b) ||
          compareIds(a.topicId, b.topicId) ||
          compareIds(a.courseId, b.courseId),
      );
    const used = load(items, date);
    let donor: ReplanItemMutation | undefined;

    for (const lesson of lessons) {
      const remaining = lesson.minutes - EXTRA;
      if (remaining >= rules.MIN_SLOT_MINUTES) {
        if (used <= capacity) donor = change(lesson, remaining);
      } else if (used + EXTRA - lesson.minutes <= capacity) {
        donor = deferLesson(input, lesson, today, capacity);
      }
      if (donor) break;
    }
    if (!donor && used + EXTRA > (lessons.length ? capacity : reserve)) continue;

    const added: ReplanItemMutation = review
      ? change(review, review.minutes + EXTRA)
      : {
          courseId: input.courseId,
          topicId: input.topicId,
          date,
          type: 'REVIEW',
          minutes: EXTRA,
          change: 'CREATED',
          previousMinutes: null,
          newMinutes: EXTRA,
        };
    return {
      action: 'ADD_REVIEW',
      reason: 'Low accuracy: add focused review before the exam.',
      deltaMinutes: EXTRA,
      mutations: donor ? [added, donor] : [added],
    };
  }
  return keep('No feasible review slot before the exam.');
}
