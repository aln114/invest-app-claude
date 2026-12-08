import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';
import { fileURLToPath } from 'node:url';

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  resolve: {
    alias: {
      '@app/domain': src('./packages/domain/src/index.ts'),
      '@app/config': src('./packages/config/src/index.ts'),
      '@app/provider': src('./packages/provider/src/index.ts'),
      '@app/observability': src('./packages/observability/src/index.ts'),
    },
  },
  test: {
    include: ['packages/**/test/**/*.test.ts', 'services/**/test/**/*.test.ts', 'apps/**/test/**/*.test.ts', 'test/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/*.e2e.test.ts'],
    testTimeout: 60_000,
    typecheck: { enabled: false },
  },
});
