// Three groups of tests: `unit` for plain functions, `app` for the real app in a
// hidden screen, and `speed` for its timing limits. All use the settings of
// vite.config.ts.
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.ts';

const app = { testTimeout: 30_000, hookTimeout: 30_000, globalSetup: ['tests/app/build.ts'] };

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      projects: [
        {
          extends: true,
          // Compiled as for the window, so that effects run.
          resolve: { conditions: ['browser'] },
          test: {
            name: 'unit',
            include: ['tests/unit/**/*.test.ts'],
            environment: './tests/unit/in-the-browser.ts',
            server: { deps: { inline: ['svelte'] } },
          },
        },
        {
          extends: true,
          test: {
            ...app,
            name: 'app',
            include: ['tests/app/**/*.test.ts'],
            exclude: ['tests/app/speed.test.ts'],
            sequence: { groupOrder: 0 },
          },
        },
        {
          extends: true,
          test: {
            ...app,
            name: 'speed',
            include: ['tests/app/speed.test.ts'],
            // After all others, so that they do not slow down what is measured.
            sequence: { groupOrder: 1 },
          },
        },
      ],
    },
  }),
);
