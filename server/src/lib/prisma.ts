import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';

const globalForPrisma = globalThis as {
  __reviewAgentPrisma?: PrismaClient;
};

let prismaInstance: PrismaClient | null = null;

export function hasDatabaseUrl(databaseUrl: string | undefined = env.DATABASE_URL): boolean {
  return typeof databaseUrl === 'string' && databaseUrl.trim().length > 0;
}

export function getPrismaClient(): PrismaClient | null {
  if (!hasDatabaseUrl()) {
    return null;
  }

  if (prismaInstance) {
    return prismaInstance;
  }

  if (env.NODE_ENV !== 'production' && globalForPrisma.__reviewAgentPrisma) {
    prismaInstance = globalForPrisma.__reviewAgentPrisma;
    return prismaInstance;
  }

  const client = new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

  prismaInstance = client;
  if (env.NODE_ENV !== 'production') {
    globalForPrisma.__reviewAgentPrisma = client;
  }

  return prismaInstance;
}

export function requirePrismaClient(): PrismaClient {
  const client = getPrismaClient();
  if (!client) {
    throw new Error('DATABASE_URL is not configured');
  }
  return client;
}

export async function disconnectPrisma(): Promise<void> {
  if (!prismaInstance) {
    return;
  }

  const client = prismaInstance;
  prismaInstance = null;
  if (globalForPrisma.__reviewAgentPrisma === client) {
    delete globalForPrisma.__reviewAgentPrisma;
  }

  await client.$disconnect();
}
