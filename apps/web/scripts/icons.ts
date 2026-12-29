// Makes the icons of the node types: `vp run icons`.
//
// Each is the picture of a type in the 3D view, in the black and white theme, as SVG in
// apps/web/assets/icons/, with a README that lists them. Values: icons.config.ts.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { iconsOf, tableOf } from './icons-lib.ts'

const out = fileURLToPath(new URL('../assets/icons/', import.meta.url))

const icons = iconsOf()
mkdirSync(out, { recursive: true })
for (const file of readdirSync(out)) rmSync(path.join(out, file))
const names = [...icons.keys()].toSorted()
for (const name of names) writeFileSync(path.join(out, `${name}.svg`), icons.get(name)!)
writeFileSync(path.join(out, 'README.md'), tableOf(names))
console.log(`${names.length} icons in ${path.relative(process.cwd(), out)}`)
