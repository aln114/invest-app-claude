/** Tick-to-screen and stale-badge e2e: real api + gateway + workers on mock replay (test/mobile-e2e). */
const shared = require('./jest.shared');
module.exports = {
  ...shared,
  testMatch: ['<rootDir>/e2e/**/*.e2e.test.tsx'],
  globalSetup: '<rootDir>/../../test/mobile-e2e/global-setup.js',
  globalTeardown: '<rootDir>/../../test/mobile-e2e/global-teardown.js',
  testTimeout: 240000,
};
