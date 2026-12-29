import { createApp } from './app';
import { env } from './config/env';
import { logger } from './lib/logger';
import { disconnectPrisma } from './lib/prisma';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info('server_started', {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
    demoMode: env.DEMO_MODE,
  });
});

let isShuttingDown = false;

function shutdown(signal: NodeJS.Signals): void {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  logger.info('server_shutdown_started', { signal });

  const forceExitTimer = setTimeout(() => {
    logger.error('server_shutdown_forced', { signal });
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close((closeErr) => {
    void (async () => {
      try {
        await disconnectPrisma();
      } catch (disconnectErr) {
        logger.error('prisma_disconnect_failed', {
          errorName: disconnectErr instanceof Error ? disconnectErr.name : 'UnknownError',
        });
      } finally {
        clearTimeout(forceExitTimer);
        if (closeErr) {
          logger.error('server_close_failed', { errorName: closeErr.name });
          process.exit(1);
        }
        logger.info('server_shutdown_complete', { signal });
        process.exit(0);
      }
    })();
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
