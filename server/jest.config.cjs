/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests', '<rootDir>/src'],
  testMatch: ['**/*.test.ts'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.test.json' }],
  },
  moduleNameMapper: {
    '^@review-agent/shared$': '<rootDir>/../shared/contracts/index.ts',
    '^@review-agent/shared/(.*)$': '<rootDir>/../shared/$1',
  },
  clearMocks: true,
};
