import { isoDateSchema } from '@review-agent/shared';

const MS_PER_DAY = 86_400_000;

// UTC day numbers keep date comparisons independent of the server's timezone and DST.
export function dayNumber(date: string): number {
  return Date.parse(isoDateSchema.parse(date) + 'T00:00:00Z') / MS_PER_DAY;
}

export function dateString(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

export function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
