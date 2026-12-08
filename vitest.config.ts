import { globSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

const TEST_GLOB = 'tests/**/*.test.{ts,tsx}';
const JSDOM_DOCBLOCK = /^\s*\/\/\s*@vitest-environment\s+jsdom\b/m;

/**
 * jsdom (React UI) tests render, flush effects, and drive user-event through a simulated DOM; under
 * heavy host load they have repeatedly exceeded Vitest's 5 s default even though the behaviour under
 * test was correct. They get a longer per-test and hook timeout. Node tests (rules, resolvers,
 * storage, collectors) keep the 5 s default so a genuinely slow backend path still fails fast.
 *
 * No retries: a retry would hide intermittent real defects and can re-run a test after a timed-out
 * attempt has left pending timers or mocks behind. A deterministic failure fails exactly as before.
 */
export const JSDOM_TEST_TIMEOUT_MS = 15_000;

// Files are classified by their own `@vitest-environment jsdom` docblock, so the longer timeout
// follows the environment wherever a jsdom test lives, and never reaches a node test.
const jsdomTestFiles = globSync(TEST_GLOB).filter((file) =>
  JSDOM_DOCBLOCK.test(readFileSync(file, 'utf8')),
);

export default defineConfig({
  test: {
    environment: 'node',
    // `include` is set per project only: `extends: true` merges arrays, so a root `include` would be
    // appended to the jsdom project's file list and pull node tests into it.
    // Cap parallel fork workers to avoid 39-file startup contention on 8-CPU hosts while keeping full isolation.
    maxWorkers: 2,
    projects: [
      {
        extends: true,
        test: {
          name: 'jsdom',
          include: jsdomTestFiles,
          testTimeout: JSDOM_TEST_TIMEOUT_MS,
          hookTimeout: JSDOM_TEST_TIMEOUT_MS,
        },
      },
      {
        extends: true,
        test: {
          name: 'node',
          include: [TEST_GLOB],
          exclude: jsdomTestFiles,
        },
      },
    ],
  },
});
