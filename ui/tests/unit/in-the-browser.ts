// The environment of the unit tests: it compiles the files as for the window, so
// that effects run.
import type { Environment } from 'vitest/runtime';

export default {
  name: 'in-the-browser',
  viteEnvironment: 'client',
  setup: () => ({ teardown() {} }),
} satisfies Environment;
