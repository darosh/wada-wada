// A text as it goes into a link, a scenario or a script, in base64url.
//
// Bytes: version | check | PPMd stream (see @wada-wada/ppmd). The model learns a list of the tokens our scripts are
// made of before it codes, which is most of the saving on short texts. The list is curated by hand and frozen
// once a link is made with it, so each has a version, and a new list is a new version: see
// apps/web/scripts/share-dictionary.ts. Links made before that are gzip (they start with 1f 8b) and still open.

import { compress, decompress } from '@wada-wada/ppmd'

const CURRENT = 1
const ORDER = 13
const MEM_SIZE = 1 << 22

/**
 * The text the model learns. Up to a line `%%` the file is tokens, one a line, comments with #, joined by spaces
 * (which fit it best). After it the text is taken as it is: the shapes of directives and of the layout block.
 */
function dictionaryText(file: string) {
  const [list, ...shapes] = file.split(/^%%\r?\n/m)
  const tokens = list
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .join(' ')
  return shapes.length ? `${tokens}\n${shapes.join('')}` : tokens
}

const dictionaries: Record<number, () => Promise<string>> = {
  1: () => import('./share-tokens-v1.txt?raw').then((m) => dictionaryText(m.default)),
}

const loaded = new Map<number, Promise<Uint8Array>>()
function dictionary(version: number) {
  const load = dictionaries[version]
  if (!load) throw new Error(`This link needs a newer version (${version})`)
  let bytes = loaded.get(version)
  if (!bytes) loaded.set(version, (bytes = load().then((text) => new TextEncoder().encode(text))))
  return bytes
}

/** One byte that tells a link cut short or mistyped from a good one, nearly always. */
function check(bytes: Uint8Array) {
  let h = 0x811c9dc5
  for (const byte of bytes) h = Math.imul(h ^ byte, 0x01000193)
  return (h ^ (h >>> 8) ^ (h >>> 16) ^ (h >>> 24)) & 255
}

function toBase64Url(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export async function packText(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  const body = compress(bytes, {
    order: ORDER,
    memSize: MEM_SIZE,
    dictionary: await dictionary(CURRENT),
  })
  const out = new Uint8Array(2 + body.length)
  out[0] = CURRENT
  out[1] = check(bytes)
  out.set(body, 2)
  return toBase64Url(out)
}

const gunzip = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(
    await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer(),
  )

/** Rejects what `packText` did not write, or what was cut short. */
export async function unpackText(packed: string): Promise<string> {
  const binary = atob(packed.replaceAll('-', '+').replaceAll('_', '/'))
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
  const decoder = new TextDecoder('utf-8', { fatal: true })
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return decoder.decode(await gunzip(bytes))
  if (bytes.length < 3 || !dictionaries[bytes[0]]) throw new Error('This is not a link')
  const text = decompress(bytes.subarray(2), {
    order: ORDER,
    memSize: MEM_SIZE,
    dictionary: await dictionary(bytes[0]),
  })
  if (check(text) !== bytes[1]) throw new Error('This link is damaged')
  return decoder.decode(text)
}
