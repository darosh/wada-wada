import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig, lazyPlugins, type Plugin } from 'vite-plus'
import { chrome } from '../../vitest.chrome.ts'
import { libraryFiles, runtimeBundle } from '../../vite.runtime.ts'

const examplesDir = fileURLToPath(new URL('../../examples/', import.meta.url))

/**
 * The examples may have other licenses than the app, and the deployed site is a
 * distribution too. So the production build carries the files themselves, under
 * `examples/`, apart from the folders that are not for the public: `dev/` (the developer's own)
 * and `test/` (the fixtures of the tests). The menu lists the `.js` files in `index.json`.
 */
function copyExamples(): Plugin {
  return {
    name: 'wada-copy-examples',
    apply: 'build',
    generateBundle() {
      const listed: string[] = []
      const hidden = new Set(['dev', 'test'])
      const walk = (dir: string) => {
        for (const entry of readdirSync(examplesDir + dir, { withFileTypes: true })) {
          const path = dir + entry.name
          if (entry.isDirectory()) {
            if (!hidden.has(path)) walk(path + '/')
          } else {
            if (path.endsWith('.js')) listed.push(path)
            this.emitFile({
              type: 'asset',
              fileName: `examples/${path}`,
              source: readFileSync(examplesDir + path),
            })
          }
        }
      }
      walk('')

      const sorted = listed.toSorted((aa: string, bb: string) => {
        // Compare the names without the extension: `a-b.js` must sort like `a-b`, not by the `.`.
        const a = aa.replace(/\.js$/, '')
        const b = bb.replace(/\.js$/, '')
        const ad = a.includes('/')
        const bd = b.includes('/')

        if (ad && bd) {
          return a.localeCompare(b)
        } else if (ad) {
          return 1
        } else if (bd) {
          return -1
        }

        return a.localeCompare(b)
      })

      this.emitFile({
        type: 'asset',
        fileName: 'examples/index.json',
        source: JSON.stringify(sorted),
      })
    },
  }
}

/**
 * The chunks the first screen does not need (the editor, the renderers, the workers, the
 * fonts) are fetched by the browser when idle, so they are in the cache when first used.
 * Those that the entry already preloads are left out.
 */
function prefetchAssets(): Plugin {
  let base = '/'
  return {
    name: 'wada-prefetch-assets',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const files = Object.keys(ctx.bundle ?? {}).filter(
          (name) => name.startsWith('assets/') && !html.includes(`${base}${name}`),
        )

        return {
          html,
          tags: files.toSorted().map((name) => ({
            tag: 'link',
            attrs: { rel: 'prefetch', crossorigin: '', href: `${base}${name}` },
            injectTo: 'head' as const,
          })),
        }
      },
    },
  }
}

const cert = (name: string) => readFileSync(new URL(`../../.cert/${name}`, import.meta.url))

/**
 * With `LAN` set, for other devices of the local network. They need HTTPS: a page of a
 * plain `http` address other than localhost has no `AudioWorklet` and no WebGPU.
 */
function lan() {
  if (!process.env.LAN) return undefined
  return { host: true, https: { key: cert('server.key'), cert: cert('server.crt') } }
}

export default defineConfig({
  server: lan(),
  plugins: lazyPlugins(() => [
    svelte(),
    runtimeBundle(),
    libraryFiles(),
    copyExamples(),
    prefetchAssets(),
  ]),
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
          setupFiles: ['../../vitest.setup.ts'],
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
