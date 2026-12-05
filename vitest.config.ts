import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{ts,tsx}'],
    // Cap parallel fork workers to avoid 39-file startup contention on 8-CPU hosts while keeping full isolation.
    maxWorkers: 2,
  },
});
