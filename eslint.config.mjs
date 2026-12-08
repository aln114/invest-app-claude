import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import local from '@app/eslint-plugin-local';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'coverage/**', 'fixtures/**', 'test/guards/fixtures/**', 'apps/mobile/*.js', 'apps/mobile/.expo/**'] },
  js.configs.recommended,
  {
    files: ['**/*.ts', '**/*.tsx'],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // Floats on prices: parseFloat / Number() / unary + are banned in domain + services + app code.
      'no-restricted-globals': ['error', { name: 'parseFloat', message: 'Use Money.of(string). Floats are banned for money.' }],
      'no-restricted-properties': ['error', { object: 'Number', property: 'parseFloat', message: 'Use Money.of(string).' }],
    },
  },
  {
    // Money guard: production source only (tests deliberately poke at runtime protections).
    files: ['packages/*/src/**/*.ts', 'services/*/src/**/*.ts', 'apps/*/src/**/*.ts', 'apps/*/src/**/*.tsx'],
    plugins: { local },
    rules: { 'local/no-float-money': 'error' },
  },
  {
    // Client may not import server code, provider adapters or vendor SDKs (see also scripts/guards/client-import.mjs).
    files: ['apps/**/*.ts', 'apps/**/*.tsx'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [
        { group: ['@app/provider', '@app/provider/*', '@app/observability', '@app/config', '**/services/**', '@nestjs/*', 'ioredis', 'pg', 'bullmq', 'smartapi*', 'kiteconnect*', 'growwapi*', '@angel-one/*'], message: 'Client must not import server code, providers or vendor SDKs.' },
      ] }],
    },
  },
  {
    // Jest module-factory mocks must use require() (hoisted above imports).
    files: ['apps/mobile/test/setup.ts'],
    rules: { '@typescript-eslint/no-require-imports': 'off', '@typescript-eslint/no-unsafe-call': 'off' },
  },
  {
    files: ['test/mobile-e2e/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { require: 'readonly', module: 'writable', __dirname: 'readonly', globalThis: 'readonly', fetch: 'readonly' } },
  },
  {
    files: ['**/*.mjs', '**/*.js'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', URL: 'readonly', setTimeout: 'readonly', fetch: 'readonly' } },
  },
  {
    files: ['**/test/**/*.ts', '**/test/**/*.tsx', 'test/**/*.ts', 'test/**/*.tsx', 'apps/mobile/e2e/**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/restrict-plus-operands': 'off',
      '@typescript-eslint/no-base-to-string': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
);
