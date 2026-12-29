import { randomUUID } from 'node:crypto';

/** Generates a prefixed unique identifier (fits the frozen `idSchema` max length of 128). */
export function createId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`;
}
