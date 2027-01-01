// Builds the npm packages that scripts import, `@wada-wada/runtime` and `@wada-wada/plugins`, each in `packages/<name>/dist/`: one minified file with its
// map and its types (`index.d.mts`, with those of the transport and of undertone in it), that has all that it needs in it, and the `package.json` that it is published by (the workspace names, `@wada-wada/<name>`, are
// those that scripts import by: they stay). `vp run packages:build`, then `vp run packages:publish`.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PUBLIC, packageFiles } from '../vite.runtime.ts'

const root = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url))

for (const name of PUBLIC) {
  const dist = root(`packages/${name}/dist/`)
  rmSync(dist, { recursive: true, force: true })
  mkdirSync(dist, { recursive: true })
  for (const [file, source] of Object.entries(await packageFiles(name)))
    writeFileSync(dist + file, source)
  // the types: `vp pack` makes the file of them, and a script of its own that we do not need
  execFileSync(
    'vp',
    [
      'pack',
      `packages/${name}/src/index.ts`,
      '--dts',
      '--no-config',
      '--tsconfig',
      'tsconfig.dts.json',
    ]
      .concat(['--out-dir', dist, '--no-clean', '--logLevel', 'error'])
      .concat([
        '--deps.always-bundle',
        '@wada-wada/transport',
        '--deps.always-bundle',
        '@liminal-hq/undertone',
      ]),
    { cwd: root(''), stdio: 'inherit' },
  )
  rmSync(dist + 'index.mjs')
  renameSync(dist + 'index.d.mts', dist + 'index.d.ts')
  const { version, description, license } = JSON.parse(
    readFileSync(root(`packages/${name}/package.json`), 'utf8'),
  )
  const manifest = {
    name: `@wada-wada/${name}`,
    version,
    description,
    license,
    repository: {
      type: 'git',
      url: 'git+https://github.com/darosh/wada-wada.git',
      directory: `packages/${name}`,
    },
    type: 'module',
    main: './index.min.js',
    types: './index.d.ts',
    exports: { '.': { types: './index.d.ts', default: './index.min.js' } },
    publishConfig: { access: 'public' },
  }
  writeFileSync(dist + 'package.json', JSON.stringify(manifest, null, 2) + '\n')
  copyFileSync(root('LICENSE'), dist + 'LICENSE')
  copyFileSync(root(`packages/${name}/README.md`), dist + 'README.md')
  console.log(`packages/${name}/dist: @wada-wada/${name}@${version}`)
}
