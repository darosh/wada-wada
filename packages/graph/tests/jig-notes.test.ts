// Notes from a plugin to another (a Jig that sends MIDI to one that plays it): a port for notes on each, and a cable that is the
// line `a.connectMidi(b)` of the code.
import { expect, test } from 'vite-plus/test'
import { buildGraph, editChanges, readMeta, withEvents, type Report } from '../src/index.ts'

const CODE = `const ctx = new AudioContext()
const melody = await loadJig(ctx, 'https://example.org/melody/')
const strings = await loadJig(ctx, 'https://example.org/strings/')
strings.connect(ctx.destination)
`
const at = (text: string) => {
  const start = CODE.indexOf(text)
  return { kind: 'call', start, end: start + text.length, literals: [] }
}
const sites = [
  at("loadJig(ctx, 'https://example.org/melody/')"),
  at("loadJig(ctx, 'https://example.org/strings/')"),
]
const node = (key: string, site: number, midi: { in: boolean; out: boolean }) => ({
  key,
  type: 'JigNode',
  bases: ['JigNode', 'AudioWorkletNode'],
  wam: true,
  midi,
  site,
  created: 1,
  collected: 0,
  started: 0,
  ended: 0,
  inputs: 1,
  outputs: 1,
  params: {},
  props: {},
})
const report = (edges: object[] = []) =>
  ({
    contexts: [{}],
    nodes: [node('m', 0, { in: true, out: true }), node('s', 1, { in: true, out: false })],
    edges,
    reached: [],
  }) as unknown as Report

const apply = (code: string, changes: { from: number; to: number; insert: string }[]) =>
  [...changes]
    .toSorted((a, b) => b.from - a.from)
    .reduce((text, c) => text.slice(0, c.from) + c.insert + text.slice(c.to), code)

const CABLE = [
  { from: 'm', to: 's', midi: true, output: 0, input: 0, sites: [2], live: 1, total: 1 },
]
const CALL = 'melody.connectMidi(strings)'

test('a plugin that takes MIDI, or sends it, says so in the graph, and a cable of notes is an event cable with ports of notes', () => {
  const graph = buildGraph(report(CABLE), [
    ...sites,
    at('strings.connect(ctx.destination)'),
  ] as never)
  expect(graph.nodes.filter((n) => n.wam).map((n) => n.midi)).toEqual([
    { in: true, out: true },
    { in: true, out: false },
  ])
  expect(graph.edges.filter((e) => e.kind === 'event')).toMatchObject([
    { outPort: 'out:note', inPort: 'in:note' },
  ])
})

test('notes are connected by a line of the code, written after both plugins are made, which takes the cable out again', () => {
  const graph = buildGraph(report(), sites as never)
  const [melody, strings] = graph.nodes.map((n) => n.id)
  const next = apply(
    CODE,
    editChanges(CODE, graph, { type: 'connect', from: melody!, to: strings!, notes: true }),
  )
  // after the connections that are there, and not as `melody.audioNode.connectMidi`
  expect(next).toContain(`strings.connect(ctx.destination)\n${CALL};\n`)
  // a plugin that sends nothing is no source
  expect(() =>
    editChanges(CODE, graph, { type: 'connect', from: strings!, to: melody!, notes: true }),
  ).toThrow(/sends no notes/)
  // the cable that the run found has the line as its source: the line is taken out
  const start = next.indexOf(CALL)
  const found = buildGraph(report(CABLE), [
    ...sites,
    { kind: 'call', start, end: start + CALL.length, literals: [] },
  ] as never)
  const edge = found.edges.find((e) => e.kind === 'event')!
  expect(apply(next, editChanges(next, found, { type: 'disconnect', edge: edge.id }))).toBe(CODE)
  // and it is not connected twice
  expect(() =>
    editChanges(next, found, { type: 'connect', from: melody!, to: strings!, notes: true }),
  ).toThrow(/already connected/)
})

// ---- with what the app has: keyboards, MIDI inputs, monitors

const BLOCK = `\n/* @wada\n{"keyboards":{"keys":{}},"midi":{"in":{}},"monitors":{"mon":{}}}\n*/\n`

test('notes go to a plugin from a keyboard or a MIDI input, and from a plugin to a monitor: the block has them, the cables are drawn', () => {
  let document = CODE + BLOCK
  const build = () => withEvents(buildGraph(report(), sites as never), document)
  const [melody, strings] = build()
    .nodes.filter((n) => n.wam)
    .map((n) => n.id)
  const connect = (from: string, to: string) => {
    document = apply(
      document,
      editChanges(document, build(), { type: 'connect', from, to, notes: true }),
    )
  }
  connect('keyboard:keys', strings!)
  connect('midi:in', strings!)
  connect(melody!, 'monitor:mon')
  const meta = readMeta(document).meta!
  expect(meta.keyboards!.keys!.instruments).toEqual([`jig:${strings}`])
  expect(meta.midi!.in!.instruments).toEqual([`jig:${strings}`])
  expect(meta.jigs![melody!]!.instruments).toEqual(['monitor:mon'])
  const cables = build().edges.filter((e) => e.kind === 'event')
  expect(cables.map((e) => `${e.from}>${e.to}`).toSorted()).toEqual(
    [`keyboard:keys>${strings}`, `midi:in>${strings}`, `${melody}>monitor:mon`].toSorted(),
  )
  // a plugin end is the port for notes, an end of the block as ever
  expect(cables.find((e) => e.to === strings && e.from === 'keyboard:keys')).toMatchObject({
    inPort: 'in:note',
  })
  expect(cables.find((e) => e.from === melody)).toMatchObject({ outPort: 'out:note' })
  // the same twice, and what a plugin takes or sends none of
  expect(() => connect('keyboard:keys', strings!)).toThrow(/already connected/)
  expect(() => connect(strings!, 'monitor:mon')).toThrow(/sends no notes/)
  expect(() => connect('monitor:mon', melody!)).toThrow(
    /sequence, a keyboard, a pad or a MIDI input/,
  )
  // the cables are cut as they were made, and what is left of the block is nothing
  for (const cable of build().edges.filter((e) => e.kind === 'event'))
    document = apply(
      document,
      editChanges(document, build(), { type: 'disconnect', edge: cable.id }),
    )
  const left = readMeta(document).meta!
  expect(left.keyboards!.keys).toEqual({})
  expect(left.jigs).toBeUndefined()
  expect(build().edges.filter((e) => e.kind === 'event')).toEqual([])
})

test('a monitor of a plugin changes its mode, and when it is deleted the plugin has none of its cable', () => {
  let document = CODE + BLOCK
  const build = () => withEvents(buildGraph(report(), sites as never), document)
  const melody = build().nodes.find((n) => n.midi?.out)!.id
  const run = (edit: Parameters<typeof editChanges>[2]) => {
    document = apply(document, editChanges(document, build(), edit))
  }
  run({ type: 'connect', from: melody, to: 'monitor:mon', notes: true })
  run({ type: 'setProp', node: 'monitor:mon', prop: 'mode', value: 'info' })
  expect(readMeta(document).meta!.monitors!.mon).toEqual({ mode: 'info' })
  expect(build().nodes.find((n) => n.id === 'monitor:mon')!.event).toMatchObject({ mode: 'info' })
  run({ type: 'delete', node: 'monitor:mon' } as never)
  expect(readMeta(document).meta!.monitors).toBeUndefined()
  expect(readMeta(document).meta!.jigs).toBeUndefined()
})
