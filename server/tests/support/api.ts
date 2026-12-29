import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { createDemoLlmProvider } from '../../src/ai/llm/demo';
import { loadDemoFixtures } from '../../src/ai/fixtures';
import { createApp } from '../../src/app';
import { AuthService } from '../../src/services/auth';
import { JobWorker } from '../../src/services/jobWorker';
import { testSecrets } from './secrets';

export const describeDb =
  process.env.RUN_INTEGRATION_TESTS === '1' && process.env.DATABASE_URL ? describe : describe.skip;

/** Isolate users and files per suite. Never truncate a shared database. */
export function createTestApi() {
  const prisma = new PrismaClient();
  const keys = testSecrets();
  const auth = new AuthService(prisma, keys);
  const prefix = randomUUID();
  const email = (label: string) => `${prefix}-${label}@reviewagent.test`;
  const fixtures = loadDemoFixtures();
  const uploadsDir = mkdtempSync(path.join(os.tmpdir(), 'review-agent-'));
  const worker = new JobWorker({
    prisma,
    uploadsDir,
    getLlm: () => createDemoLlmProvider({ fixtures }),
  });
  const app = createApp({
    demoMode: true,
    checkDatabase: async () => true,
    services: { prisma, auth, worker, fixtures, uploadsDir },
  });
  async function close() {
    await worker.whenIdle();
    worker.stop();
    try {
      await prisma.user.deleteMany({
        where: { email: { startsWith: prefix, endsWith: '@reviewagent.test' } },
      });
    } finally {
      await prisma.$disconnect();
      rmSync(uploadsDir, { recursive: true, force: true });
    }
  }
  return { app, auth, prisma, email, keys, worker, uploadsDir, close };
}
