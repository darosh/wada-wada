import { defineConfig } from 'vite-plus'
import { chrome } from '../../vitest.chrome.ts'
import { runtimeBundle } from '../../vite.runtime.ts'

// needs a page that was never clicked, so it does not share one with other files
const blocked = 'tests/browser/blocked.test.ts'

export default defineConfig({
  plugins: [runtimeBundle()],
  test: {
    name: 'sandbox',
    browser: {
      ...chrome,
      instances: [
        {
          browser: 'chromium',
          name: 'sandbox',
          include: ['tests/browser/**/*.test.ts'],
          exclude: [blocked],
        },
        { browser: 'chromium', name: 'sandbox-blocked', include: [blocked] },
      ],
    },
    // the tests listen for several seconds
    testTimeout: 30_000,
    setupFiles: ['../../vitest.setup.ts'],
  },
})
