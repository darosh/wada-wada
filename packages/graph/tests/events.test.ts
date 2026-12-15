import { expect, test } from 'vite-plus/test'
import {
  applyChanges,
  editChanges,
  emptyGraph,
  eventsOf,
  isMetaEdit,
  readMeta,
  withEvents,
  type Edit,
  type Graph,
} from '../src/index.ts'

const drums = `import { Clock, play } from "@wada-wada/runtime";
const ctx = new AudioContext();
const clock = new Clock(ctx);

/** @instrument */
const playKick = (time) => {};
/** @instrument */
const playSnare = (time) => {};
/**
 * @instrument
 * @param {number} time  @time
 * @param {number} frequency  @hz
 */
const playBass = (time, frequency) => {};

const beat = play("kick ~ snare ~", { kick: playKick, snare: playSnare }, { clock, name: "beat" });
play("c2 e2", playBass, { clock });
`

const graphOf = (document: string): Graph => withEvents(emptyGraph(), document)
const run = (document: string, edit: Edit) =>
  applyChanges(document, editChanges(document, graphOf(document), edit))
const refused = (document: string, edit: Edit) => {
  try {
    editChanges(document, graphOf(document), edit)
  } catch (error) {
    return (error as Error).message
  }
}

test('instruments and sequences are nodes, and the voices are event cables', () => {
  const { nodes, edges } = eventsOf(drums)
  expect(nodes.map((n) => [n.id, n.type])).toEqual([
    ['instrument:playKick', 'Instrument'],
    ['instrument:playSnare', 'Instrument'],
    ['instrument:playBass', 'Instrument'],
    ['clip:beat', 'Clip'],
    ['clip:#1', 'Clip'],
  ])
  expect(nodes.find((n) => n.id === 'clip:beat')!.event).toEqual({
    kind: 'clip',
    name: 'beat',
    pattern: 'kick ~ snare ~',
  })
  expect(nodes.find((n) => n.id === 'instrument:playBass')!.event).toMatchObject({ pitch: 'hz' })
  expect(edges.map((e) => [e.id, e.kind])).toEqual([
    ['clip:beat>instrument:playKick', 'event'],
    ['clip:beat>instrument:playSnare', 'event'],
    ['clip:#1>instrument:playBass', 'event'],
  ])
  // each cable links to the entry in the code
  const [source] = edges[0]!.sources
  expect(drums.slice(source!.start, source!.end)).toBe('kick: playKick')
})

test('only play from the runtime makes a sequence', () => {
  expect(eventsOf(`const play = () => {};\nplay("a", {}, {});`).nodes).toEqual([])
  const { nodes } = eventsOf(`import * as w from "@wada-wada/runtime";\nw.play("a", {});`)
  expect(nodes.map((n) => n.id)).toEqual(['clip:#1'])
})

test('keyboards come from the metadata block', () => {
  const document = `${drums}/* @wada\n{\n  "version": 1,\n  "keyboards": { "keys": { "instrument": "playBass" } }\n}\n*/\n`
  const { nodes, edges } = eventsOf(document)
  expect(nodes.at(-1)).toMatchObject({ id: 'keyboard:keys', type: 'Keyboard' })
  expect(edges.at(-1)).toMatchObject({ id: 'keyboard:keys>instrument:playBass', sources: [] })
})

test('keyboards and pads have their entry of the block as source', () => {
  const base = `${drums}/* @wada\n{\n  "version": 1,\n  "keyboards": {\n    "keys": {"instruments":["playKick"]},\n    "low": {}\n  },\n  "pads": {\n    "hits": {"instruments":["playBass"]}\n  }\n}\n*/\n`
  const { nodes } = eventsOf(base)
  const text = (id: string) => {
    const { start, end } = nodes.find((n) => n.id === id)!.source!
    return base.slice(start, end)
  }
  expect(text('keyboard:keys')).toBe('"keys": {"instruments":["playKick"]}')
  expect(text('keyboard:low')).toBe('"low": {}')
  expect(text('pad:hits')).toBe('"hits": {"instruments":["playBass"]}')
  // the first form, written on one line, has none: nothing is guessed
  const inline = `${drums}/* @wada\n{\n  "version": 1,\n  "keyboards": { "keys": {} }\n}\n*/\n`
  expect(eventsOf(inline).nodes.at(-1)!.source).toBeUndefined()
})

test('withEvents replaces the event nodes it had', () => {
  const once = graphOf(drums)
  expect(withEvents(once, drums)).toEqual(once)
  expect(withEvents(once, 'const a = 1;').nodes).toEqual([])
})

test('connect adds an entry to the voices, and disconnect takes it out', () => {
  const connected = run(drums, {
    type: 'connect',
    from: 'clip:beat',
    to: 'instrument:playBass',
  })
  expect(connected).toContain('{ kick: playKick, snare: playSnare, bass: playBass }')
  expect(
    refused(connected, { type: 'connect', from: 'clip:beat', to: 'instrument:playBass' }),
  ).toBe('already connected')

  // the pattern does not use bass, so it can go
  const back = run(connected, { type: 'disconnect', edge: 'clip:beat>instrument:playBass' })
  expect(back).toBe(drums)

  expect(refused(drums, { type: 'disconnect', edge: 'clip:beat>instrument:playKick' })).toContain(
    `still uses "kick"`,
  )
})

test('an entry is taken out from the middle and the end, and the layout is kept', () => {
  const document = `import { play } from "@wada-wada/runtime";
/** @instrument */
const a = (time) => {};
/** @instrument */
const b = (time) => {};
/** @instrument */
const c = (time) => {};
play("~", {
  a,
  b,
  c,
}, {});
`
  expect(run(document, { type: 'disconnect', edge: 'clip:#1>instrument:b' })).toContain(
    '{\n  a,\n  c,\n}',
  )
  expect(run(document, { type: 'disconnect', edge: 'clip:#1>instrument:c' })).toContain(
    '{\n  a,\n  b,\n}',
  )
  const added = run(document.replace('  c,\n', ''), {
    type: 'connect',
    from: 'clip:#1',
    to: 'instrument:c',
  })
  expect(added).toContain('  b,\n  c,\n}')
})

test('a sequence that plays one instrument is pointed at another, and can be left with none', () => {
  const retargeted = run(drums, { type: 'connect', from: 'clip:#1', to: 'instrument:playKick' })
  expect(retargeted).toContain(`play("c2 e2", playKick, { clock });`)
  const cut = run(drums, { type: 'disconnect', edge: 'clip:#1>instrument:playBass' })
  expect(cut).toContain(`play("c2 e2", null, { clock });`)
  expect(eventsOf(cut).edges.map((e) => e.id)).not.toContain('clip:#1>instrument:playBass')
  expect(eventsOf(cut).nodes.map((n) => n.id)).toContain('clip:#1')
  // and it is connected again: a pitched instrument plays all notes, a drum has its word
  expect(run(cut, { type: 'connect', from: 'clip:#1', to: 'instrument:playBass' })).toContain(
    `play("c2 e2", playBass, { clock });`,
  )
  expect(run(cut, { type: 'connect', from: 'clip:#1', to: 'instrument:playKick' })).toContain(
    `play("c2 e2", { kick: playKick }, { clock });`,
  )
  const spread = `import { play } from "@wada-wada/runtime";
/** @instrument */
const a = (time) => {};
const voices = { a };
play("a", voices, {});`
  expect(refused(spread, { type: 'connect', from: 'clip:#1', to: 'instrument:a' })).toBeDefined()
  // not before it is declared
  const late = `import { play } from "@wada-wada/runtime";
/** @instrument */
const a = (time) => {};
play("c3", a, {});
/** @instrument */
const b = (time) => {};`
  const raised = run(late, { type: 'connect', from: 'clip:#1', to: 'instrument:b' })
  expect(raised.indexOf('const b =')).toBeLessThan(raised.indexOf('play('))
  expect(eventsOf(raised).edges.map((e) => e.id)).toContain('clip:#1>instrument:b')
  // not when what it uses is declared below the sequence
  const tied = `${late.replace('const b = (time) => {};', 'const b = (time) => limit;')}\nconst limit = 1;`
  expect(refused(tied, { type: 'connect', from: 'clip:#1', to: 'instrument:b' })).toContain(
    'uses limit',
  )
})

test("audio and notes can't be mixed", () => {
  const graph = graphOf(drums)
  graph.nodes.push({
    id: 'gain',
    key: '0:GainNode',
    type: 'GainNode',
    instances: { created: 1, alive: 1, started: 0, ended: 0 },
    params: {},
    props: {},
  })
  expect(() =>
    editChanges(drums, graph, { type: 'connect', from: 'gain', to: 'instrument:playKick' }),
  ).toThrow("can't be mixed")
})

test('adding an instrument, a sequence and a keyboard', () => {
  const empty = `const ctx = new AudioContext();\n`
  const withInstrument = run(empty, { type: 'add', nodeType: 'Instrument' })
  expect(eventsOf(withInstrument).nodes.map((n) => n.id)).toEqual(['instrument:playVoice'])
  expect(eventsOf(withInstrument).nodes[0]!.event).toMatchObject({ pitch: 'hz', gate: false })

  const withClip = run(withInstrument, { type: 'add', nodeType: 'Clip' })
  expect(withClip).toContain(`import { play } from "@wada-wada/runtime";`)
  // it is not connected to the instrument, which may not be the one to play
  expect(withClip).toContain(`const sequence = play("~", null, { ctx });`)
  expect(eventsOf(withClip).edges).toEqual([])
  // a second one has no need for a second import, and joins the clock
  const clocked = run(`${withClip}const clock = new Clock(ctx);\n`, {
    type: 'add',
    nodeType: 'Clip',
  })
  expect(clocked.match(/import \{ play \}/g)).toHaveLength(1)
  expect(clocked).toContain('{ clock }')

  const withKeys = run(withInstrument, { type: 'add', nodeType: 'Keyboard' })
  expect(readMeta(withKeys).meta?.keyboards).toEqual({ keys: {} })
  expect(eventsOf(withKeys).edges).toEqual([])

  expect(refused('const a = 1;', { type: 'add', nodeType: 'Instrument' })).toContain('AudioContext')
})

test('keyboards are connected and disconnected in the metadata block alone', () => {
  const base = `${drums}/* @wada\n{\n  "version": 1,\n  "keyboards": { "keys": {} }\n}\n*/\n`
  const connected = run(base, {
    type: 'connect',
    from: 'keyboard:keys',
    to: 'instrument:playKick',
  })
  expect(readMeta(connected).meta?.keyboards).toEqual({ keys: { instruments: ['playKick'] } })
  expect(connected.slice(0, connected.indexOf('/* @wada'))).toBe(drums)
  // one keyboard plays several instruments
  const both = run(connected, {
    type: 'connect',
    from: 'keyboard:keys',
    to: 'instrument:playBass',
  })
  expect(readMeta(both).meta?.keyboards).toEqual({
    keys: { instruments: ['playKick', 'playBass'] },
  })
  expect(eventsOf(both).edges.map((e) => e.id)).toEqual([
    'clip:beat>instrument:playKick',
    'clip:beat>instrument:playSnare',
    'clip:#1>instrument:playBass',
    'keyboard:keys>instrument:playKick',
    'keyboard:keys>instrument:playBass',
  ])
  expect(refused(both, { type: 'connect', from: 'keyboard:keys', to: 'instrument:playBass' })).toBe(
    'already connected',
  )
  const cut = run(both, { type: 'disconnect', edge: 'keyboard:keys>instrument:playKick' })
  expect(readMeta(cut).meta?.keyboards).toEqual({ keys: { instruments: ['playBass'] } })
  // keyboards of the first form are still read
  const old = `${drums}/* @wada\n{\n  "version": 1,\n  "keyboards": { "keys": { "instrument": "playBass" } }\n}\n*/\n`
  expect(eventsOf(old).edges.at(-1)!.id).toBe('keyboard:keys>instrument:playBass')
  expect(
    readMeta(run(old, { type: 'connect', from: 'keyboard:keys', to: 'instrument:playKick' })).meta
      ?.keyboards,
  ).toEqual({
    keys: { instruments: ['playBass', 'playKick'] },
  })
  const gone = run(cut, { type: 'delete', node: 'keyboard:keys' })
  expect(readMeta(gone).meta?.keyboards).toBeUndefined()

  expect(isMetaEdit({ type: 'connect', from: 'keyboard:keys', to: 'x' })).toBe(true)
  expect(isMetaEdit({ type: 'connect', from: 'clip:a', to: 'x' })).toBe(false)
  expect(isMetaEdit({ type: 'add', nodeType: 'Keyboard' })).toBe(true)
})

test('delete takes out what nothing uses', () => {
  // a sequence plays it
  expect(refused(drums, { type: 'delete', node: 'instrument:playKick' })).toBe('beat plays it')

  // the bass is played by an unnamed sequence: delete that first, then the bass
  const noClip = run(drums, { type: 'delete', node: 'clip:#1' })
  expect(noClip).not.toContain('c2 e2')
  const noBass = run(noClip, { type: 'delete', node: 'instrument:playBass' })
  expect(noBass).not.toContain('playBass')
  expect(noBass).not.toContain('@hz')
  expect(eventsOf(noBass).nodes.map((n) => n.id)).toEqual([
    'instrument:playKick',
    'instrument:playSnare',
    'clip:beat',
  ])

  // a variable that the code goes on to use is kept
  const used = `${drums}beat.stop();\n`
  expect(refused(used, { type: 'delete', node: 'clip:beat' })).toContain('beat is also used')
})

test('deleting an instrument leaves the keyboards that played it with none', () => {
  const document = `const ctx = new AudioContext();
/** @instrument */
const hit = (time) => {};
/* @wada
{
  "version": 1,
  "keyboards": { "keys": { "instrument": "hit" } }
}
*/
`
  const placed = document.replace(
    '"keyboards"',
    '"nodes": { "instrument:hit": { "x": 1, "y": 2 } },\n  "cells": { "instrument:hit": [1, 0] },\n  "groups": { "g": { "members": ["instrument:hit"] } },\n  "keyboards"',
  )
  const next = run(placed, { type: 'delete', node: 'instrument:hit' })
  expect(readMeta(next).meta?.nodes).toBeUndefined()
  expect(readMeta(next).meta?.cells).toBeUndefined()
  expect(readMeta(next).meta?.groups).toBeUndefined()
  expect(next).not.toContain('const hit')
  expect(readMeta(next).meta?.keyboards).toEqual({ keys: {} })
})

test('pads come from the metadata block, with a note of their own', () => {
  const document = `${drums}/* @wada\n{\n  "version": 2,\n  "pads": { "kick": { "pitch": 36, "instruments": ["playKick"] }, "pad": {} }\n}\n*/\n`
  const { nodes, edges } = eventsOf(document)
  expect(nodes.filter((n) => n.type === 'Pad')).toMatchObject([
    { id: 'pad:kick', outputs: 1, event: { kind: 'pad', pitch: 36 } },
    // middle C when it has none
    { id: 'pad:pad', event: { kind: 'pad', pitch: 60 } },
  ])
  expect(edges.at(-1)).toMatchObject({ id: 'pad:kick>instrument:playKick', sources: [] })
})

test('pads are added, connected, set and deleted in the metadata block alone', () => {
  const added = run(drums, { type: 'add', nodeType: 'Pad' })
  expect(readMeta(added).meta?.pads).toEqual({ pad: {} })
  expect(readMeta(run(added, { type: 'add', nodeType: 'Pad' })).meta?.pads).toEqual({
    pad: {},
    pad2: {},
  })

  // a gate has no pitch: a pad can play it all the same
  const connected = run(added, { type: 'connect', from: 'pad:pad', to: 'instrument:playKick' })
  expect(readMeta(connected).meta?.pads).toEqual({ pad: { instruments: ['playKick'] } })
  const both = run(connected, { type: 'connect', from: 'pad:pad', to: 'instrument:playBass' })
  expect(readMeta(both).meta?.pads).toEqual({ pad: { instruments: ['playKick', 'playBass'] } })
  expect(refused(both, { type: 'connect', from: 'pad:pad', to: 'instrument:playBass' })).toBe(
    'already connected',
  )

  // the note is kept while the cables change
  const tuned = run(both, { type: 'setParam', node: 'pad:pad', param: 'pitch', value: 38.4 })
  expect(readMeta(tuned).meta?.pads?.pad).toEqual({
    pitch: 38,
    instruments: ['playKick', 'playBass'],
  })
  expect(
    readMeta(run(tuned, { type: 'setParam', node: 'pad:pad', param: 'pitch', value: 500 })).meta
      ?.pads?.pad?.pitch,
  ).toBe(127)
  expect(
    refused(tuned, { type: 'setParam', node: 'pad:pad', param: 'volume', value: 1 }),
  ).toContain('no volume')

  const cut = run(tuned, { type: 'disconnect', edge: 'pad:pad>instrument:playKick' })
  expect(readMeta(cut).meta?.pads?.pad).toEqual({ pitch: 38, instruments: ['playBass'] })
  const none = run(cut, { type: 'disconnect', edge: 'pad:pad>instrument:playBass' })
  expect(readMeta(none).meta?.pads?.pad).toEqual({ pitch: 38 })

  expect(readMeta(run(none, { type: 'delete', node: 'pad:pad' })).meta?.pads).toBeUndefined()

  expect(isMetaEdit({ type: 'add', nodeType: 'Pad' })).toBe(true)
  expect(isMetaEdit({ type: 'connect', from: 'pad:pad', to: 'x' })).toBe(true)
  expect(isMetaEdit({ type: 'setParam', node: 'pad:pad', param: 'pitch', value: 1 })).toBe(true)
  expect(isMetaEdit({ type: 'setParam', node: 'osc', param: 'frequency', value: 1 })).toBe(false)
})

test('deleting an instrument leaves the pads that played it with none', () => {
  const alone = `/** @instrument */\nconst playKick = (time) => {};\n/** @instrument */\nconst playBass = (time) => {};\n`
  const document = `${alone}/* @wada\n{\n  "version": 2,\n  "pads": { "p": { "pitch": 40, "instruments": ["playKick", "playBass"] } }\n}\n*/\n`
  const next = run(document, { type: 'delete', node: 'instrument:playKick' })
  expect(readMeta(next).meta?.pads).toEqual({ p: { pitch: 40, instruments: ['playBass'] } })
})

test('tips come from the metadata block, with their text found in it', () => {
  const document = `${drums}/* @wada\n{\n  "version": 2,\n  "tips": {\n    "note": {"text":"Play \\"me\\""},\n    "tip2": {}\n  }\n}\n*/\n`
  const { nodes } = eventsOf(document)
  const tips = nodes.filter((n) => n.type === 'Tip')
  expect(tips).toMatchObject([
    { id: 'tip:note', inputs: 0, outputs: 0, event: { kind: 'tip', text: 'Play "me"' } },
    // the default text, which is not written there: nothing to point at
    { id: 'tip:tip2', event: { kind: 'tip', text: '!' } },
  ])
  const { start, end } = tips[0]!.source!
  expect(JSON.parse(document.slice(start, end))).toBe('Play "me"')
  expect(tips[1]!.source).toBeUndefined()
})

test('tips are added with their text written out, and deleted, in the metadata block alone', () => {
  const added = run(drums, { type: 'add', nodeType: 'Tip' })
  expect(readMeta(added).meta?.tips).toEqual({ tip: { text: '!' } })
  expect(readMeta(run(added, { type: 'add', nodeType: 'Tip' })).meta?.tips).toHaveProperty('tip2')
  const tip = eventsOf(added).nodes.find((n) => n.type === 'Tip')
  expect(added.slice(tip!.source!.start, tip!.source!.end)).toBe('"!"')
  expect(isMetaEdit({ type: 'add', nodeType: 'Tip' })).toBe(true)
  expect(isMetaEdit({ type: 'delete', node: 'tip:tip' })).toBe(true)
  // other edits of the block keep it
  const moved = run(added, { type: 'move', positions: { 'tip:tip': { x: 1, y: 2 } } })
  expect(readMeta(moved).meta?.tips).toEqual({ tip: { text: '!' } })
  expect(readMeta(run(added, { type: 'delete', node: 'tip:tip' })).meta?.tips).toBeUndefined()
})

test('a broken tip makes the block ignored', () => {
  const document = `${drums}/* @wada\n{\n  "version": 2,\n  "tips": { "a": { "text": 3 } }\n}\n*/\n`
  expect(readMeta(document).error).toContain('"tips"')
})
