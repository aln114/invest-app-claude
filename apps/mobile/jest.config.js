/** Unit/component tests (no services needed). */
const shared = require('./jest.shared');
module.exports = { ...shared, testMatch: ['<rootDir>/test/**/*.test.ts?(x)'] };
