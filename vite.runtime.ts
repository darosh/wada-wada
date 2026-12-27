// `virtual:wada-loudness`: the loudness meter worklet, see `loudnessSource` below.
// `virtual:wada-lib/<name>`: the source text of a library of `packages/` (see `LIBRARIES` below) as one file, with its dependencies
// inside, but for those that are other libraries: those it imports by name. The sandbox sends it into its iframe, which can only load
// blobs and can't resolve their relative imports, and points the names at the blobs. A project that uses the sandbox adds this plugin
// to its Vite config.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, type Plugin } from 'vite-plus'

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

/** The libraries of this repository: the name that scripts import each by, and where its source is. */
const LIBRARIES: Record<string, string> = {
  transport: 'packages/transport/src/index.ts',
  runtime: 'packages/runtime/src/index.ts',
  plugins: 'packages/plugins/src/index.ts',
  'plugins-gui': 'packages/plugins-gui/src/index.ts',
}
const PREFIX = 'virtual:wada-lib/'

/** A library of this repository as one file, with what it imports of the others left as their names. Also the files that it is made of. */
async function buildLibrary(name: string, { minify = false, standalone = false } = {}) {
  const entry = fileURLToPath(new URL(`./${LIBRARIES[name]}`, import.meta.url))
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify,
      // a file for a page of its own is read in a debugger: it has its map beside it
      sourcemap: standalone,
      target: 'esnext',
      lib: { entry, formats: ['es'], fileName: 'library' },
      // what it imports of the others is left as their names: the frame points those at the modules that it has made of them
      rolldownOptions: {
        // a file for a page of its own has all that it needs in it
        external: (id: string) => !standalone && id.startsWith('@wada-wada/'),
        output: { codeSplitting: false },
      },
    },
  })
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) =>
    'output' in r ? r.output : [],
  )
  const chunk = outputs.find((o) => o.type === 'chunk' && o.isEntry)
  if (chunk?.type !== 'chunk') throw new Error('the library did not build')
  return chunk
}

/** The libraries that a script imports by their address: the others are those of the app, or are in these. */
const PUBLIC = ['runtime', 'plugins']

/**
 * Puts the libraries that scripts import in a build as files, `<name>.min.js` at its root, for a script to import by their address, from
 * a page of its own (`https://darosh.github.io/wada-wada/runtime.min.js`). Each has all that it needs in it (the runtime has the
 * transport). On GitHub Pages they are sent for any site to import. They are one address, which is changed by the next deploy: for a
 * script to be sure of what it imports they would have to be in a folder of their own for each release.
 */
export function libraryFiles(): Plugin {
  return {
    name: 'wada-library-files',
    apply: 'build',
    async generateBundle() {
      for (const name of PUBLIC) {
        const { code, map } = await buildLibrary(name, { minify: true, standalone: true })
        const file = `${name}.min.js`
        // the build names its map after its own file: here it is beside the library, by the name that the library has
        const source = code.replace(
          '//# sourceMappingURL=library.js.map',
          `//# sourceMappingURL=${file}.map`,
        )
        this.emitFile({ type: 'asset', fileName: file, source })
        if (map)
          this.emitFile({
            type: 'asset',
            fileName: `${file}.map`,
            source: JSON.stringify({ ...map, file }),
          })
      }
    },
  }
}

export function runtimeBundle(): Plugin {
  return {
    name: 'wada-runtime-bundle',
    resolveId: (source) =>
      source === loudnessId ||
      (source.startsWith(PREFIX) && source.slice(PREFIX.length) in LIBRARIES)
        ? `\0${source}`
        : undefined,
    async load(resolved) {
      if (resolved === `\0${loudnessId}`)
        return `export default ${JSON.stringify(loudnessSource())};`
      if (!resolved.startsWith(`\0${PREFIX}`)) return
      const chunk = await buildLibrary(resolved.slice(PREFIX.length + 1))
      for (const file of chunk.moduleIds) if (!file.startsWith('\0')) this.addWatchFile(file)
      return `export default ${JSON.stringify(chunk.code)};`
    },
  }
}
