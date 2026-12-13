import { defineConfig } from 'vite-plus'
import { chrome } from '../../vitest.chrome.ts'
import { runtimeBundle } from '../../vite.runtime.ts'

export default defineConfig({
  plugins: [runtimeBundle()],
  test: {
    name: 'sandbox',
    include: ['tests/browser/**/*.test.ts'],
    browser: chrome,
    // the tests listen for several seconds
    testTimeout: 30_000,
  },
})
