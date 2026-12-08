import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';
import { fileURLToPath } from 'node:url';
import type { UserConfig } from 'vitest/config';

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const shared: Pick<UserConfig, 'plugins' | 'resolve'> = {
  plugins: [swc.vite({ module: { type: 'es6' } }) as NonNullable<UserConfig['plugins']>[number]],
  resolve: {
    alias: {
      '@app/domain': src('./packages/domain/src/index.ts'),
      '@app/config': src('./packages/config/src/index.ts'),
      '@app/provider': src('./packages/provider/src/index.ts'),
      '@app/observability': src('./packages/observability/src/index.ts'),
    },
  },
};


export default defineConfig({
  ...shared,
  test: {
    include: ['packages/**/test/**/*.test.ts', 'services/**/test/**/*.test.ts', 'apps/**/test/**/*.test.ts', 'test/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/*.e2e.test.ts', 'apps/mobile/**'], // the app's tests run under jest-expo
    testTimeout: 60_000,
  },
});
