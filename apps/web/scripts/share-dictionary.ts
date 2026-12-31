// Drafts the list of tokens a link's PPMd model learns before it codes anything (see apps/web/src/share/share.ts).
//
//   vpx apps/web/scripts/share-dictionary.ts <version>
//
// writes apps/web/src/share/share-tokens-v<version>.txt: one token per line, the identifiers, numbers and strings
// that the files below use in at least two of them. It is a draft. The file is the source from then on: cut what is
// noise, add what links will be full of, and it never needs the examples again. This script will not overwrite it.
// A version is frozen once links are made with it: a change is the next version, added to share.ts.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = new URL('../../..', import.meta.url).pathname
const version = Number(process.argv[2])
if (!Number.isInteger(version) || version < 1 || version > 255) {
  throw new Error('usage: share-dictionary.ts <version 1-255>')
}

const include = [
  'examples/composite-fx.js',
  'examples/composite-lfo.js',
  'examples/composite-pluck.js',
  'examples/composite-synth.js',
  'examples/cs-80.js',
  'examples/external-foley.js',
  'examples/external-tuna.js',
  'examples/external-undertone.js',
  'examples/formant.js',
  'examples/keys-piano.js',
  'examples/multichannel-drums.js',
  'examples/remote-sample.js',
  'examples/reverb-freeverb.js',
  'examples/reverb-galactic3.js',
  'examples/test/all-types.js',
  'examples/test/midi.js',
  'examples/test/modulation-loop.js',
  'examples/test/panner.js',
  'examples/test/snippets.js',
  'examples/test/seq-three-voices.js',
]

const out = path.join(root, `apps/web/src/share/share-tokens-v${version}.txt`)
if (existsSync(out)) throw new Error(`${out} exists: it is the curated list, not to be overwritten`)

const token = /[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|"[^"\n]*"|'[^'\n]*'/g
const filesOf = new Map<string, number>()
for (const file of include) {
  const text = readFileSync(path.join(root, file), 'utf8')
  for (const t of new Set(text.match(token))) filesOf.set(t, (filesOf.get(t) ?? 0) + 1)
}
const tokens = [...filesOf]
  .filter(([, n]) => n >= 2)
  .map(([t]) => t)
  // oxlint-disable-next-line unicorn/no-array-sort -- a fresh array, and this file is outside the project's lib
  .sort()

const head = `# Tokens the link dictionary teaches the model, joined by spaces. Drafted by apps/web/scripts/share-dictionary.ts.\n# Frozen once links are made with it: a change is the next version.\n`
writeFileSync(out, `${head}${tokens.join('\n')}\n`)
console.log(`${out}: ${tokens.length} tokens`)
