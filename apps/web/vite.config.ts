import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig, lazyPlugins } from 'vite-plus'
import { chrome } from '../../vitest.chrome.ts'
import { runtimeBundle } from '../../vite.runtime.ts'

export default defineConfig({
  plugins: lazyPlugins(() => [svelte(), runtimeBundle()]),
  // The examples import it, and only the sandbox resolves that. Without this the scan
  // for dependencies fails, and a first test run is reloaded halfway.
  optimizeDeps: {
    exclude: ['@wada-wada/runtime'],
    include: [
      '@wada-wada/ui-3d > @darosh/twlch',
      // found only when the editor is first shown, which would reload the page
      'monaco-editor/editor',
      'monaco-editor/features/register.all',
      'monaco-editor/languages/definitions/javascript/register',
      'monaco-editor/languages/definitions/typescript/register',
      'monaco-editor/languages/features/typescript/register',
    ],
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'web',
          include: ['tests/browser/**/*.test.ts'],
          browser: { ...chrome, viewport: { width: 1600, height: 950 } },
          testTimeout: 30_000,
        },
      },
      {
        extends: true,
        test: {
          name: 'web-build',
          include: ['tests/build/**/*.test.ts'],
          testTimeout: 60_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
})
