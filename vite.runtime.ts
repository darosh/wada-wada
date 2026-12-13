// `virtual:wada-runtime`: the source text of `packages/runtime` as one file with its
// dependencies inside. The sandbox sends it into its iframe, which can only load
// blobs and can't resolve their relative imports. A project that uses the sandbox
// adds this plugin to its Vite config.
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'vite-plus'

const entry = fileURLToPath(new URL('./packages/runtime/src/index.ts', import.meta.url))
const id = 'virtual:wada-runtime'

export function runtimeBundle(): Plugin {
  return {
    name: 'wada-runtime-bundle',
    resolveId: (source) => (source === id ? `\0${id}` : undefined),
    async load(resolved) {
      if (resolved !== `\0${id}`) return
      const result = await build({
        configFile: false,
        logLevel: 'silent',
        build: {
          write: false,
          minify: false,
          target: 'esnext',
          lib: { entry, formats: ['es'], fileName: 'runtime' },
          rolldownOptions: { output: { codeSplitting: false } },
        },
      })
      const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) =>
        'output' in r ? r.output : [],
      )
      const chunk = outputs.find((o) => o.type === 'chunk' && o.isEntry)
      if (chunk?.type !== 'chunk') throw new Error('the runtime did not build')
      for (const file of chunk.moduleIds) if (!file.startsWith('\0')) this.addWatchFile(file)
      return `export default ${JSON.stringify(chunk.code)};`
    },
  }
}
