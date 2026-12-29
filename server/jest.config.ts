import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  moduleNameMapper: {
    '^@review-agent/shared$': '<rootDir>/../shared/contracts/index.ts',
  },
  clearMocks: true,
};

export default config;
