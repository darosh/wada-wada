import { defineConfig } from 'vite-plus'
import { chrome } from '../../vitest.chrome.ts'

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'ui-3d', include: ['tests/*.test.ts'] },
      },
      {
        extends: true,
        // found up front, so that a first run is not reloaded halfway
        optimizeDeps: { include: ['pixi.js', '@pixi/3d', '@pixi/3d/extras', '@darosh/twlch'] },
        test: {
          name: 'ui-3d-browser',
          include: ['tests/browser/**/*.test.ts'],
          browser: { ...chrome, viewport: { width: 800, height: 600 } },
          // as long as the other browser projects: a test of motion may wait for a slow frame
          testTimeout: 30_000,
          setupFiles: ['../../vitest.setup.ts', './tests/browser/setup.ts'],
        },
      },
    ],
  },
})
