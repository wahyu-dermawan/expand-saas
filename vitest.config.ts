// Standalone Vitest configuration (does not import vite.config.ts to avoid VitePWA/Tailwind overhead).
export default {
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 15000,
  },
}
