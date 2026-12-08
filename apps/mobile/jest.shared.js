module.exports = {
  preset: 'jest-expo',
  rootDir: __dirname,
  moduleNameMapper: {
    '^@app/domain$': '<rootDir>/../../packages/domain/src/index.ts',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  transformIgnorePatterns: [
    'node_modules/(?!(?:\\.pnpm/[^/]+/node_modules/)?((jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|expo-.*|react-native-.*|@shopify/.*|victory-native|decimal\\.js))',
  ],
  setupFiles: ['<rootDir>/test/setup.ts'],
};
