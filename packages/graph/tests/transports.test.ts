import { expect, test } from 'vite-plus/test'
import { eventsOf, transportsOf } from '../src/index.ts'

const CODE = `import { createTransport } from '@wada-wada/runtime'

/**
 * The song.
 * @transport
 */
const song = createTransport(ctx, { bpm: 96, signature: [3, 4] })

/** @transport */
const other = createTransport(ctx, { bpm: tempo })

// not tagged
const plain = createTransport(ctx, { bpm: 120 })

/** @transport */
const notATransport = somethingElse()
`

test('a const of the top level made by createTransport, under @transport, is a transport; the plain numbers of its options are read', () => {
  expect(transportsOf(CODE).map(({ name, bpm, signature }) => ({ name, bpm, signature }))).toEqual([
    { name: 'song', bpm: 96, signature: [3, 4] },
    { name: 'other', bpm: undefined, signature: undefined },
  ])
})

test('the site runs from its comment to the end of its statement', () => {
  const [song] = transportsOf(CODE)
  expect(CODE.slice(song!.start, song!.end)).toMatch(
    /^\/\*\*[\s\S]*createTransport\(ctx, \{ bpm: 96, signature: \[3, 4\] \}\)$/,
  )
  expect(song!.line).toBe(7)
})

test('each is a node of the graph, `transport:name`, that takes and gives nothing', () => {
  const { nodes, edges } = eventsOf(CODE)
  const found = nodes.filter((n) => n.type === 'Transport')
  expect(found.map((n) => n.id)).toEqual(['transport:song', 'transport:other'])
  expect(found[0]).toMatchObject({
    inputs: 0,
    outputs: 0,
    event: { kind: 'transport', name: 'song', bpm: 96, signature: [3, 4] },
    source: { kind: 'declare', variable: 'song' },
  })
  expect(edges).toEqual([])
})

test('code without the tag, or that does not parse, has none', () => {
  expect(transportsOf('const t = createTransport(ctx, { bpm: 90 })')).toEqual([])
  expect(transportsOf('/** @transport */ const t = createTransport(ctx, {')).toEqual([])
})

test('the code is the same when it imports the runtime by the address that it is served from', () => {
  const code = `import { play } from 'https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js'
/** @instrument */
const blip = (time) => {}
play('a b', blip)
`
  expect(eventsOf(code).nodes.map((n) => n.type)).toEqual(['Instrument', 'Clip'])
})
