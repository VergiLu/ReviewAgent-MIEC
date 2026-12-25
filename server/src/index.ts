import path from 'node:path';
import dotenv from 'dotenv';
import { createApp } from './app';
import { parseEnv } from './config/env';
import { prisma } from './lib/prisma';

// The repo-root .env is the single source of truth for all workspace packages;
// server/.env is still honoured as a fallback without overriding existing values.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env'), override: false });

function main(): void {
  const env = parseEnv(process.env);
  const app = createApp({
    demoMode: env.DEMO_MODE,
    corsOrigin: env.CORS_ORIGIN,
    checkDatabase: async () => {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    },
  });

  const server = app.listen(env.PORT, () => {
    console.log(
      `[server] ReviewAgent API listening on http://localhost:${env.PORT} (demoMode=${env.DEMO_MODE})`,
    );
  });

  const shutdown = (signal: string): void => {
    console.log(`[server] ${signal} received, shutting down...`);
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
