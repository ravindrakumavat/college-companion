import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Integration tests: cross-tenant isolation against a throwaway
// Postgres (TEST_DATABASE_URL). The suite skips cleanly when the
// variable is unset — see docs/testing.md.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      'server-only': path.resolve(__dirname, 'tests/stubs/server-only.ts'),
    },
  },
  test: {
    include: ['tests/integration/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 60000,
    // One worker: the suite owns the throwaway database.
    maxWorkers: 1,
  },
})
