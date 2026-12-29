import {
  SCHEDULER_CONSTANTS as rules,
  type ScheduledPlanItemDraft as Item,
  type SchedulerExistingPlanItem as ExistingItem,
  type SchedulerInput,
  type SchedulerOutput,
  type SchedulerServiceContract,
} from '@review-agent/shared';
import { compareIds, dateString, dayNumber } from './scheduler.calendar';
import { replanForTopic } from './scheduler.replan';

export { replanForTopic };

const SLOT = rules.MIN_SLOT_MINUTES;

interface Lesson {
  topicId: string;
  minutes: number;
  priority: number;
  overdue: boolean;
}

interface Course {
  id: string;
  exam: number;
  weight: number;
  lessons: Lesson[];
  lastSlot: number;
}

interface Day {
  number: number;
  date: string;
  used: number;
  carried: number;
  minutes: Map<string, number>;
  pending: Set<string>;
  skippedLessons: Set<string>;
  items: Item[];
}

interface Review {
  course: Course;
  topicId: string;
  due: number;
  minutes: number;
  overdue: boolean;
}

function itemKey(item: Item): string {
  return JSON.stringify([item.courseId, item.topicId, item.date, item.type]);
}

function compareHistory(a: ExistingItem, b: ExistingItem): number {
  return (
    compareIds(a.date, b.date) ||
    compareIds(a.courseId, b.courseId) ||
    compareIds(a.topicId, b.topicId) ||
    compareIds(a.type, b.type) ||
    compareIds(a.status, b.status) ||
    compareIds(a.id ?? '', b.id ?? '') ||
    b.minutes - a.minutes
  );
}

function compareLessons(a: Lesson, b: Lesson): number {
  return b.priority - a.priority || compareIds(a.topicId, b.topicId);
}

function booked(day: Day, course: Course): number {
  return day.minutes.get(course.id) ?? 0;
}

function record(day: Day, item: Item, carried: boolean): void {
  day.items.push(item);
  day.used += item.minutes;
  if (item.status === 'PENDING') day.pending.add(item.courseId);
  if (carried) day.carried += item.minutes;
  day.minutes.set(item.courseId, (day.minutes.get(item.courseId) ?? 0) + item.minutes);
}

function canLearn(course: Course, day: Day): boolean {
  return (
    day.number + 1 < course.exam &&
    course.lessons.some((lesson) => !day.skippedLessons.has(lesson.topicId))
  );
}

function needsTurn(course: Course, day: Day): boolean {
  return (
    course.exam - day.number <= rules.ACTIVE_EXAM_WINDOW_DAYS &&
    course.lastSlot < day.number - 1 &&
    booked(day, course) < SLOT
  );
}

function reviewDraft(course: Course, topicId: string, day: Day, minutes: number): Item {
  return {
    courseId: course.id,
    topicId,
    date: day.date,
    minutes,
    type: 'REVIEW',
    status: 'PENDING',
  };
}

/** The mutable working state belongs to one call of generatePlan, never to its caller. */
function createWindow(input: SchedulerInput) {
  const start = dayNumber(input.startDate);
  const capacity = Math.max(0, Math.round(input.dailyHours * 60));
  const target = Math.floor(capacity * (1 - (input.bufferRatio ?? rules.DEFAULT_BUFFER_RATIO)));
  const rolloverLimit = Math.floor(capacity * rules.MAX_ROLLOVER_CAPACITY_RATIO);
  const warnings = new Set<string>();
  const days: Day[] = Array.from({ length: input.horizonDays }, (_, i) => ({
    number: start + i,
    date: dateString(start + i),
    used: 0,
    carried: 0,
    items: [],
    minutes: new Map(),
    pending: new Set(),
    skippedLessons: new Set(),
  }));

  const courses = new Map<string, Course>();
  for (const { id, examDate, credits } of input.courses) {
    const exam = dayNumber(examDate);
    if (exam > start) {
      courses.set(id, {
        id,
        exam,
        weight: credits / (exam - start),
        lessons: [],
        lastSlot: start - 2,
      });
    }
  }
  return {
    start,
    capacity,
    target,
    rolloverLimit,
    warnings,
    days,
    courses,
    occupied: new Set<string>(),
    history: [] as Item[],
  };
}

type WindowState = ReturnType<typeof createWindow>;

function collectWork(plan: WindowState, input: SchedulerInput): Review[] {
  const { courses, start, days, occupied, history } = plan;
  const existing = [...input.existingItems].sort(compareHistory);
  const learned = new Map<string, ExistingItem>();
  const previousLessons = new Map<string, ExistingItem>();
  const priorReviews = new Set<string>();

  for (const item of existing) {
    if (item.type === 'LEARN' && item.status === 'PENDING') {
      if (!previousLessons.has(item.topicId)) previousLessons.set(item.topicId, item);
    }
    if (item.type === 'REVIEW' && item.status !== 'SKIPPED') priorReviews.add(item.topicId);
    if (item.status === 'PENDING' || occupied.has(itemKey(item))) continue;
    occupied.add(itemKey(item));
    const day = days[dayNumber(item.date) - start];
    if (item.status === 'SKIPPED' && item.type === 'LEARN') day?.skippedLessons.add(item.topicId);
    if (item.status !== 'DONE') continue;

    // Completed rows are immutable, including their ids and out-of-window history.
    if (day) record(day, { ...item }, false);
    else history.push({ ...item });
    if (item.type === 'LEARN') learned.set(item.topicId, item);
  }

  const topics = new Map(input.topics.map((topic) => [topic.id, topic]));
  for (const topic of topics.values()) {
    const course = courses.get(topic.courseId);
    if (!course || learned.has(topic.id)) continue;
    const prior = previousLessons.get(topic.id);
    // An existing review can be the only evidence of a lesson outside the input window.
    if (!prior && priorReviews.has(topic.id)) continue;

    const overdue = !!prior && prior.date < input.startDate;
    course.lessons.push({
      topicId: topic.id,
      minutes: Math.max(SLOT, overdue ? prior.minutes : topic.minutes),
      priority:
        (topic.importance * topic.difficulty * (1 - 0.5 * topic.mastery)) / (course.exam - start),
      overdue,
    });
  }
  for (const course of courses.values()) course.lessons.sort(compareLessons);

  // Preserve explicit review lengths (including quiz adjustments) and regenerate
  // spaced reviews from the most recent completed lesson for each topic.
  const reviews: Review[] = [];
  const explicitReviews = new Set<string>();
  for (const item of existing) {
    if (item.type !== 'REVIEW' || item.status !== 'PENDING') continue;
    const course = courses.get(item.courseId);
    if (!course || topics.get(item.topicId)?.courseId !== course.id) continue;
    if (previousLessons.has(item.topicId) && !learned.has(item.topicId)) continue;
    const due = dayNumber(item.date);
    explicitReviews.add(itemKey(item));
    reviews.push({
      course,
      topicId: item.topicId,
      due,
      minutes: item.minutes,
      overdue: due < start,
    });
  }
  for (const item of learned.values()) {
    const course = courses.get(item.courseId);
    if (!course || topics.get(item.topicId)?.courseId !== course.id) continue;
    const completed = dayNumber(item.date);
    for (const offset of rules.SPACED_REVIEW_OFFSETS_DAYS) {
      const due = completed + offset;
      const day = days[due - start];
      if (!day || explicitReviews.has(itemKey(reviewDraft(course, item.topicId, day, SLOT))))
        continue;
      reviews.push({ course, topicId: item.topicId, due, minutes: SLOT, overdue: false });
    }
  }
  return reviews;
}

// Recompute the set of competing courses per day. A course with neither a lesson
// nor a scheduled review cannot limit another course to half the day.
function courseLimit(plan: WindowState, course: Course, day: Day): number {
  const { capacity, rolloverLimit, courses } = plan;
  const half = Math.floor(capacity * rules.IMMINENT_SINGLE_COURSE_MAX_SHARE);
  let limit = rolloverLimit;
  for (const peer of courses.values()) {
    if (peer.id === course.id || peer.exam <= day.number) continue;
    if (!canLearn(peer, day) && !day.pending.has(peer.id)) continue;
    if (peer.exam - day.number <= rules.IMMINENT_EXAM_DAYS) limit = half;
    // A new reservation must also respect the cap on an existing reservation.
    if (course.exam - day.number <= rules.IMMINENT_EXAM_DAYS && booked(day, peer) > half) return 0;
  }
  return limit;
}

// A duplicate or non-urgent review can block a competitor twice: it fills
// the review day and prevents a lesson the preceding day (which needs +1).
function reviewReserve(plan: WindowState, course: Course, day: Day): number {
  const { courses } = plan;
  if (booked(day, course) < SLOT && course.exam - day.number <= rules.ACTIVE_EXAM_WINDOW_DAYS) {
    return 0;
  }
  let reserve = 0;
  for (const peer of courses.values()) {
    if (
      peer.exam - day.number <= rules.ACTIVE_EXAM_WINDOW_DAYS &&
      booked(day, peer) < SLOT &&
      canLearn(peer, day)
    )
      reserve += SLOT;
  }
  return reserve;
}

function canReserveReview(plan: WindowState, course: Course, day: Day, urgent: boolean): boolean {
  const { rolloverLimit, capacity, target } = plan;
  const limit = day.carried
    ? Math.min(rolloverLimit, capacity + day.carried)
    : urgent || course.exam - day.number <= rules.IMMINENT_EXAM_DAYS
      ? capacity
      : target;
  return (
    day.used + SLOT <= limit &&
    day.used + SLOT + reviewReserve(plan, course, day) <= Math.max(capacity, limit) &&
    booked(day, course) + SLOT <= courseLimit(plan, course, day)
  );
}

function scheduleReviews(plan: WindowState, reviews: Review[]): void {
  const { days, start, occupied, capacity, rolloverLimit, warnings } = plan;
  // Register simultaneous demand before filling a day, so the first course cannot
  // consume the second one's half. Completed/skipped slots do not create demand.
  for (const { due, course, topicId, minutes } of reviews) {
    const day = days[Math.max(0, due - start)];
    if (
      day &&
      day.number < course.exam &&
      !occupied.has(itemKey(reviewDraft(course, topicId, day, minutes)))
    ) {
      day.pending.add(course.id);
    }
  }
  reviews.sort(
    (a, b) => a.course.exam - b.course.exam || a.due - b.due || compareIds(a.topicId, b.topicId),
  );
  for (const review of reviews) {
    const { course, topicId, due, minutes, overdue } = review;
    for (let i = Math.max(0, due - start); i < days.length; i++) {
      const day = days[i];
      if (!day || day.number >= course.exam) break;
      const item = reviewDraft(course, topicId, day, minutes);
      if (occupied.has(itemKey(item))) break;
      const limit = overdue ? rolloverLimit : Math.min(rolloverLimit, capacity + day.carried);
      if (
        day.used + minutes <= limit &&
        booked(day, course) + minutes <= courseLimit(plan, course, day)
      ) {
        record(day, item, overdue);
        occupied.add(itemKey(item));
        break;
      }
      warnings.add(day.date + ': insufficient capacity for all due reviews.');
    }
  }
}

function placeLesson(
  plan: WindowState,
  course: Course,
  day: Day,
  lesson: Lesson,
  minutes: number,
): boolean {
  const { days, start, occupied, warnings } = plan;
  const item: Item = {
    courseId: course.id,
    topicId: lesson.topicId,
    date: day.date,
    type: 'LEARN',
    status: 'PENDING',
    minutes,
  };
  if (occupied.has(itemKey(item))) return false;

  const reservations: { day: Day; review: Item }[] = [];
  for (const offset of rules.SPACED_REVIEW_OFFSETS_DAYS) {
    const future = days[day.number - start + offset];
    if (!future || future.number >= course.exam) break;
    const review = reviewDraft(course, lesson.topicId, future, SLOT);
    if (occupied.has(itemKey(review))) continue;
    if (!canReserveReview(plan, course, future, needsTurn(course, day))) return false;
    reservations.push({ day: future, review });
  }

  record(day, item, lesson.overdue);
  occupied.add(itemKey(item));
  for (const reservation of reservations) {
    record(reservation.day, reservation.review, false);
    occupied.add(itemKey(reservation.review));
  }
  if (minutes < lesson.minutes)
    warnings.add(day.date + ': lesson shortened to fit the available time.');
  return true;
}

// If tomorrow cannot accept a new lesson and its reviews, the two-day
// guarantee has to be satisfied today, even if this course ran yesterday.
function reserveToday(plan: WindowState, course: Course, day: Day): boolean {
  const { days, start, capacity } = plan;
  if (needsTurn(course, day)) return true;
  if (booked(day, course) >= SLOT || course.exam - day.number > rules.ACTIVE_EXAM_WINDOW_DAYS) {
    return false;
  }
  const tomorrow = days[day.number - start + 1];
  if (!tomorrow || booked(tomorrow, course) >= SLOT) return false;
  if (!canLearn(course, tomorrow) || tomorrow.used + SLOT > capacity) return true;
  return rules.SPACED_REVIEW_OFFSETS_DAYS.some((offset) => {
    const future = days[tomorrow.number - start + offset];
    return future && future.number < course.exam && !canReserveReview(plan, course, future, true);
  });
}

function scheduleDay(plan: WindowState, day: Day): void {
  const { courses, start, target, capacity, rolloverLimit, warnings } = plan;
  const active = [...courses.values()].filter((course) => canLearn(course, day));
  // Keep one usable slot per course when they all fit. Otherwise reserve only
  // imminent turns, so fractional quotas cannot strand the last few minutes.
  const missing = active.filter((course) => booked(day, course) < SLOT);
  const reserved = new Set(
    day.used + missing.length * SLOT <= target
      ? missing
      : missing.filter((course) => reserveToday(plan, course, day)),
  );
  const due = (course: Course) => reserved.has(course) && booked(day, course) < SLOT;
  active.sort(
    (a, b) =>
      Number(due(b)) - Number(due(a)) ||
      a.lastSlot - b.lastSlot ||
      b.weight - a.weight ||
      compareIds(a.id, b.id),
  );

  const weight = active.reduce((sum, course) => sum + course.weight, 0);
  const urgent = active.some((course) => {
    const remaining = course.exam - day.number - 1;
    const work = course.lessons.reduce((total, lesson) => total + lesson.minutes, 0);
    return (
      remaining < rules.IMMINENT_EXAM_DAYS && work > (remaining * target * course.weight) / weight
    );
  });
  const preventStarvation = day.number > start && day.used + reserved.size * SLOT > target;
  const regularBudget = urgent || preventStarvation ? capacity : target;
  const hasBacklog =
    day.carried > 0 || active.some((course) => course.lessons.some((lesson) => lesson.overdue));
  const budget = hasBacklog ? rolloverLimit : regularBudget;

  // First pass apportions minutes by credits × urgency. A second pass redistributes
  // unused quota when a course runs out of work or hits the imminent-exam ceiling.
  for (const sharePass of [true, false]) {
    let waiting = active.filter(due).length;
    for (const course of active) {
      const turn = due(course);
      if (turn) waiting--;
      const quota = sharePass ? Math.floor((budget * course.weight) / weight) : budget;
      const ceiling = Math.min(courseLimit(plan, course, day), Math.max(turn ? SLOT : 0, quota));
      while (course.lessons.length) {
        const index = course.lessons.findIndex((lesson) => !day.skippedLessons.has(lesson.topicId));
        const lesson = course.lessons[index];
        if (!lesson) break;
        const limit = lesson.overdue
          ? rolloverLimit
          : day.carried
            ? Math.min(rolloverLimit, capacity + day.carried)
            : regularBudget;
        const available = limit - day.used;
        const reserve = Math.min(waiting * SLOT, Math.max(0, available - (due(course) ? SLOT : 0)));
        const room = Math.min(ceiling - booked(day, course), available - reserve);
        if (room < SLOT) break;
        if (
          lesson.minutes > room &&
          !lesson.overdue &&
          !urgent &&
          (booked(day, course) >= SLOT || (sharePass && !turn))
        )
          break;
        if (!placeLesson(plan, course, day, lesson, Math.min(lesson.minutes, room))) break;
        course.lessons.splice(index, 1);
      }
    }
  }

  for (const course of active) {
    if (booked(day, course) >= SLOT) course.lastSlot = day.number;
    else if (needsTurn(course, day) && day.number > start) {
      warnings.add(day.date + ': not enough free slots for all upcoming exams.');
    }
  }
  if (day.used > target) {
    warnings.add(
      day.date + (day.carried ? ': missed work carried forward.' : ': daily buffer reduced.'),
    );
  }
}

/**
 * Generate the whole window without a clock, database, or mutation of caller-owned arrays.
 * A topic has one LEARN slot. Its reviews reserve capacity before the next topic is placed.
 */
export function generatePlan(input: SchedulerInput): SchedulerOutput {
  const plan = createWindow(input);
  const reviews = collectWork(plan, input);
  scheduleReviews(plan, reviews);
  for (const day of plan.days) scheduleDay(plan, day);

  const { courses, warnings, history, days, capacity } = plan;
  if ([...courses.values()].some((course) => course.lessons.length > 0)) {
    warnings.add('Some lessons could not fit before the end of the planning window or exam.');
  }
  const items = [...history, ...days.flatMap((day) => day.items)].sort((a, b) =>
    compareIds(a.date, b.date),
  );
  return {
    dailyCapacityMinutes: capacity,
    totalMinutes: items.reduce((total, item) => total + item.minutes, 0),
    items,
    warnings: [...warnings],
  };
}

export const scheduler: SchedulerServiceContract = { generatePlan, replanForTopic };
