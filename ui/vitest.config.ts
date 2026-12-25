// Two groups of tests: `unit` for plain functions, `app` for the real app in a
// hidden screen. Both use the settings of vite.config.ts.
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [
        { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
        {
          extends: true,
          test: {
            name: 'app',
            include: ['tests/app/**/*.test.ts'],
            globalSetup: ['tests/app/build.ts'],
            testTimeout: 30_000,
            hookTimeout: 30_000,
          },
        },
      ],
    },
  }),
);
