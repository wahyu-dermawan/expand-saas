import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^(\.{1,2}\/.*)\.js$/,
        replacement: '$1.ts',
      },
    ],
  },
  test: {
    environment: 'node',
    include: ['server/__tests__/**/*.test.ts'],
    testTimeout: 15000,
  },
})
