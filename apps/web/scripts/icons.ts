// Makes the icons of the node types: `vp run icons`.
//
// Each is the picture of a type in the 3D view, in the black and white theme, as SVG in
// apps/web/assets/icons/, with a README that lists them. The table of them also replaces what is
// between `<!-- <node-icons> -->` and `<!-- </node-icons> -->` in any other Markdown file.
// Values: icons.config.ts.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { blockOf, ICONS, iconsOf, MARKS, readmeOf, replaced } from './icons-lib.ts'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const out = path.join(root, ICONS)

const icons = iconsOf()
mkdirSync(out, { recursive: true })
for (const file of readdirSync(out)) rmSync(path.join(out, file))
const names = [...icons.keys()].toSorted()
for (const name of names) writeFileSync(path.join(out, `${name}.svg`), icons.get(name)!)
writeFileSync(path.join(out, 'README.md'), readmeOf(names))

// the other files that have the marks, with the folder as they reach it
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '*.md'], {
  cwd: root,
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean)
const updated: string[] = []
for (const file of files) {
  const full = path.join(root, file)
  if (path.relative(full, path.join(out, 'README.md')) === '') continue
  const text = readFileSync(full, 'utf8')
  if (!text.includes(MARKS.open)) continue
  const next = replaced(
    text,
    blockOf(names, path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file)),
  )
  if (next === undefined) throw new Error(`${file} has ${MARKS.open} and not ${MARKS.close}`)
  if (next !== text) writeFileSync(full, next)
  updated.push(file)
}
console.log(`${names.length} icons in ${path.relative(process.cwd(), out)}`)
for (const file of updated) console.log(`table in ${file}`)
