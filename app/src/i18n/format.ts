import { translate, type Locale } from './translate';

/** 把 YYYY-MM-DD 当作本地日历日，避免 UTC 午夜的时区偏移。 */
function parseDateOnly(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0);
  }

  return new Date(value);
}

/**
 * 2027-01-05 → 2027年1月5日 · 周二 / Jan 5, 2027 · Tue
 * 若 includeYear=false，则省略年份。
 */
export function formatExamDate(value: string, locale: Locale, includeYear = true): string {
  const date = parseDateOnly(value);
  if (Number.isNaN(date.getTime())) return value;

  const weekday = new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    weekday: 'short',
  }).format(date);

  if (locale === 'zh') {
    const year = includeYear ? `${date.getFullYear()}年` : '';
    return `${year}${date.getMonth() + 1}月${date.getDate()}日 · ${weekday}`;
  }

  const month = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(date);
  const year = includeYear ? `, ${date.getFullYear()}` : '';
  return `${month} ${date.getDate()}${year} · ${weekday}`;
}

/** 距考试天数；按本地日历日计算，不是 24 小时整除。 */
export function daysUntilExam(value: string, now: Date = new Date()): number {
  const date = parseDateOnly(value);
  if (Number.isNaN(date.getTime())) return 0;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const examDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  return Math.round((examDay.getTime() - today.getTime()) / 86_400_000);
}

export function formatCountdown(days: number, locale: Locale): string {
  if (days < 0) return translate(locale, 'courses.countdownEnded');
  if (days === 0) return translate(locale, 'courses.countdownToday');
  if (days === 1) return translate(locale, 'courses.countdownTomorrow');
  return translate(locale, 'courses.countdownDays', { days });
}

/** 0–1 → 62%；无数据显示「暂无 / No data」。 */
export function formatPercent(value: number | null | undefined, locale: Locale): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return translate(locale, 'me.noData');
  }

  return new Intl.NumberFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatMinutes(minutes: number, locale: Locale): string {
  return translate(locale, 'common.minutes', { minutes });
}

export function formatHours(hours: number, locale: Locale): string {
  return translate(locale, 'common.hours', { hours });
}
