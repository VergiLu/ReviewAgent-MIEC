import type { PrismaClient } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma';

export interface HealthRepository {
  ping(): Promise<boolean>;
}

export class PrismaHealthRepository implements HealthRepository {
  private readonly clientProvider: () => PrismaClient | null;

  constructor(clientProvider: () => PrismaClient | null = getPrismaClient) {
    this.clientProvider = clientProvider;
  }

  async ping(): Promise<boolean> {
    const prisma = this.clientProvider();
    if (!prisma) {
      return false;
    }

    try {
      await prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }
}
