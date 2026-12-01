import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const pkg = (name: string, sub = '') =>
  fileURLToPath(new URL(`./packages/${name}/src/${sub}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@school360\/(shared|validation|api-contracts|integrations)$/,
        replacement: `${pkg('$1')}index.ts`.replace(/\\/g, '/'),
      },
      {
        find: /^@school360\/(shared|validation|api-contracts|integrations)\/(.+)$/,
        replacement: `${pkg('$1')}$2`.replace(/\\/g, '/'),
      },
    ],
  },
  test: {
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false,
    exclude: ['**/node_modules/**', '**/dist/**', '**/.next/**', 'tests/e2e/**'],
  },
});
