import path from 'node:path';
import dotenv from 'dotenv';
import type { LlmProviderContract } from '@review-agent/shared';
import { createAiProviders } from './ai';
import { createApp } from './app';
import { parseEnv } from './config/env';
import { resolveUploadsDir } from './config/paths';
import { prisma } from './lib/prisma';
import { AuthService } from './services/auth';
import { logger } from './lib/logger';
import { JobWorker } from './services/jobWorker';

// The repo-root .env is the single source of truth for all workspace packages;
// server/.env is still honoured as a fallback without overriding existing values.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env'), override: false });

function main(): void {
  const env = parseEnv(process.env);
  const uploadsDir = resolveUploadsDir(env.UPLOAD_DIR);

  let cachedLlm: LlmProviderContract | undefined;
  const getLlm = (): LlmProviderContract => {
    if (!cachedLlm) {
      cachedLlm = createAiProviders(env).llm;
    }
    return cachedLlm;
  };

  const worker = new JobWorker({ prisma, uploadsDir, getLlm });
  const auth = new AuthService(prisma, env);

  const app = createApp({
    demoMode: env.DEMO_MODE,
    corsOrigin: env.CORS_ORIGIN,
    checkDatabase: async () => {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    },
    services: { prisma, worker, uploadsDir, auth },
  });

  // Reset jobs left in PROCESSING by a previous crash/restart and resume PENDING jobs.
  void worker.start().catch((error: unknown) => {
    logger.error('job_worker_recovery_failed', {
      errorName: error instanceof Error ? error.name : 'Error',
    });
  });

  const server = app.listen(env.PORT, () => {
    console.log(
      `[server] ReviewAgent API listening on http://localhost:${env.PORT} (demoMode=${env.DEMO_MODE})`,
    );
  });

  const shutdown = (signal: string): void => {
    console.log(`[server] ${signal} received, shutting down...`);
    worker.stop();
    server.close(() => {
      void prisma
        .$disconnect()
        .catch(() => undefined)
        .finally(() => process.exit(0));
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
