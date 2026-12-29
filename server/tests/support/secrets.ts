import { randomBytes } from 'node:crypto';
import type { AuthSecrets } from '../../src/services/auth';

export function testSecrets(): AuthSecrets {
  return {
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
    JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
    PASSWORD_PEPPER: randomBytes(32).toString('hex'),
  };
}
