import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Unit tests: pure business rules, no database, no network.
// Integration tests live in vitest.integration.config.ts.
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      'server-only': path.resolve(__dirname, 'tests/stubs/server-only.ts'),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
  },
})
