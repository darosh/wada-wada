// `virtual:wada-loudness`: the loudness meter worklet, see `loudnessSource` below.
// `virtual:wada-runtime`: the source text of `packages/runtime` as one file with its
// dependencies inside. The sandbox sends it into its iframe, which can only load
// blobs and can't resolve their relative imports. A project that uses the sandbox
// adds this plugin to its Vite config.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'vite-plus'

const entry = fileURLToPath(new URL('./packages/runtime/src/index.ts', import.meta.url))
const id = 'virtual:wada-runtime'
const loudnessId = 'virtual:wada-loudness'

/**
 * The processor of `loudness-worklet`, under our own name, so that code which loads the
 * library itself can still register it, and with a way to end it: it never does by itself.
 * Its highest true peak is made to start over with each message, so that it can be shown
 * as it is now too: whoever listens keeps the highest.
 */
function loudnessSource() {
  const from = createRequire(new URL('./packages/sandbox/package.json', import.meta.url))
  const file = path.join(path.dirname(from.resolve('loudness-worklet')), 'loudness.worklet.js')
  let found = false
  const source = readFileSync(file, 'utf8').replace(
    /registerProcessor\(`loudness-processor`,\s*(\w+)\)/,
    (_, Processor) => {
      found = true
      return `registerProcessor('wada-loudness',class extends ${Processor}{constructor(o){super(o);this.port.onmessage=()=>(this.done=true)}process(i,o){if(this.done)return false;const t=this.previousTime,r=super.process(i,o);if(this.previousTime!==t)this.views[0][8]=-1/0;return r}})`
    },
  )
  if (!found) throw new Error('loudness-worklet is not as expected, see vite.runtime.ts')
  // it goes on to the deployed site, so its license goes with it. The entry is in `packages/lib/dist`
  const license = readFileSync(path.join(path.dirname(file), '../../../LICENSE'), 'utf8')
  return `/*! loudness-worklet, https://github.com/lcweden/loudness-worklet\n\n${license}*/\n${source}`
}

export function runtimeBundle(): Plugin {
  return {
    name: 'wada-runtime-bundle',
    resolveId: (source) => (source === id || source === loudnessId ? `\0${source}` : undefined),
    async load(resolved) {
      if (resolved === `\0${loudnessId}`)
        return `export default ${JSON.stringify(loudnessSource())};`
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
