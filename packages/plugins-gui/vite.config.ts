import { defineConfig } from 'vite-plus'
import { chrome } from '../../vitest.chrome.ts'

// the windows are made of DOM: shadow roots, SVG with a layout, a sandboxed frame
export default defineConfig({
  test: {
    name: 'plugins-gui',
    include: ['tests/**/*.test.ts'],
    browser: chrome,
    setupFiles: ['../../vitest.setup.ts'],
    coverage: { include: ['src/**'] },
  },
})
