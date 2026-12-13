/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  // No <rootDir> prefix: on Windows it yields a backslash path that the glob never matches.
  testMatch: ['**/{features,db,lib,shared}/**/__tests__/**/*.test.ts'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.jest.json' }],
  },
};
