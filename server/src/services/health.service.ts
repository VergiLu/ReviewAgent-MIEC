import type { HealthResponseData } from '@review-agent/shared';
import type { HealthRepository } from '../repositories/health.repository';

export interface HealthServiceOptions {
  demoMode: boolean;
}

export class HealthService {
  private readonly repository: HealthRepository;
  private readonly demoMode: boolean;

  constructor(repository: HealthRepository, options: HealthServiceOptions) {
    this.repository = repository;
    this.demoMode = options.demoMode;
  }

  async checkHealth(): Promise<HealthResponseData> {
    const isDbUp = await this.repository.ping();

    return {
      status: isDbUp ? 'ok' : 'degraded',
      db: isDbUp ? 'up' : 'down',
      demoMode: this.demoMode,
    };
  }
}
