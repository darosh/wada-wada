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
    autostart: true,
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
  const document = `${drums}/* @wada\n{\n  "keyboards": { "keys": { "instrument": "playBass" } }\n}\n*/\n`
  const { nodes, edges } = eventsOf(document)
  expect(nodes.at(-1)).toMatchObject({ id: 'keyboard:keys', type: 'Keyboard' })
  expect(edges.at(-1)).toMatchObject({ id: 'keyboard:keys>instrument:playBass', sources: [] })
})

test('keyboards and pads have their entry of the block as source', () => {
  const base = `${drums}/* @wada\n{\n  "keyboards": {\n    "keys": {"instruments":["playKick"]},\n    "low": {}\n  },\n  "pads": {\n    "hits": {"instruments":["playBass"]}\n  }\n}\n*/\n`
  const { nodes } = eventsOf(base)
  const text = (id: string) => {
    const { start, end } = nodes.find((n) => n.id === id)!.source!
    return base.slice(start, end)
  }
  expect(text('keyboard:keys')).toBe('"keys": {"instruments":["playKick"]}')
  expect(text('keyboard:low')).toBe('"low": {}')
  expect(text('pad:hits')).toBe('"hits": {"instruments":["playBass"]}')
  // the first form, written on one line, has none: nothing is guessed
  const inline = `${drums}/* @wada\n{\n  "keyboards": { "keys": {} }\n}\n*/\n`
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
  const base = `${drums}/* @wada\n{\n  "keyboards": { "keys": {} }\n}\n*/\n`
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
  const old = `${drums}/* @wada\n{\n  "keyboards": { "keys": { "instrument": "playBass" } }\n}\n*/\n`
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
  const document = `${drums}/* @wada\n{\n  "pads": { "kick": { "pitch": 36, "instruments": ["playKick"] }, "pad": {} }\n}\n*/\n`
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
  const document = `${alone}/* @wada\n{\n  "pads": { "p": { "pitch": 40, "instruments": ["playKick", "playBass"] } }\n}\n*/\n`
  const next = run(document, { type: 'delete', node: 'instrument:playKick' })
  expect(readMeta(next).meta?.pads).toEqual({ p: { pitch: 40, instruments: ['playBass'] } })
})

test('tips come from the metadata block, with their text found in it', () => {
  const document = `${drums}/* @wada\n{\n  "tips": {\n    "note": {"text":"Play \\"me\\""},\n    "tip2": {}\n  }\n}\n*/\n`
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
  const document = `${drums}/* @wada\n{\n  "tips": { "a": { "text": 3 } }\n}\n*/\n`
  expect(readMeta(document).error).toContain('"tips"')
})

test('MIDI inputs come from the metadata block, on every channel unless they have one', () => {
  const document = `${drums}/* @wada\n{\n  "midi": { "pedal": { "channel": 10, "instruments": ["playKick"] }, "midi": {} }\n}\n*/\n`
  const { nodes, edges } = eventsOf(document)
  expect(nodes.filter((n) => n.type === 'MidiIn')).toMatchObject([
    { id: 'midi:pedal', outputs: 1, event: { kind: 'midi', channel: 10 } },
    { id: 'midi:midi', event: { kind: 'midi', channel: 0 } },
  ])
  expect(edges.at(-1)).toMatchObject({ id: 'midi:pedal>instrument:playKick', sources: [] })
})

test('MIDI inputs are added, connected, set and deleted in the metadata block alone', () => {
  const added = run(drums, { type: 'add', nodeType: 'MidiIn' })
  expect(readMeta(added).meta?.midi).toEqual({ midi: {} })
  expect(readMeta(run(added, { type: 'add', nodeType: 'MidiIn' })).meta?.midi).toEqual({
    midi: {},
    midi2: {},
  })
  const connected = run(added, { type: 'connect', from: 'midi:midi', to: 'instrument:playKick' })
  expect(readMeta(connected).meta?.midi).toEqual({ midi: { instruments: ['playKick'] } })
  expect(
    refused(connected, { type: 'connect', from: 'midi:midi', to: 'instrument:playKick' }),
  ).toBe('already connected')
  const tuned = run(connected, {
    type: 'setParam',
    node: 'midi:midi',
    param: 'channel',
    value: 3.4,
  })
  expect(readMeta(tuned).meta?.midi?.midi).toEqual({ channel: 3, instruments: ['playKick'] })
  const high = run(tuned, { type: 'setParam', node: 'midi:midi', param: 'channel', value: 99 })
  expect(readMeta(high).meta?.midi?.midi?.channel).toBe(16)
  // 0 is every channel, which is not written
  const all = run(tuned, { type: 'setParam', node: 'midi:midi', param: 'channel', value: 0 })
  expect(readMeta(all).meta?.midi?.midi).toEqual({ instruments: ['playKick'] })
  expect(refused(tuned, { type: 'setParam', node: 'midi:midi', param: 'pitch', value: 1 })).toMatch(
    /no pitch/,
  )
  const cut = run(tuned, { type: 'disconnect', edge: 'midi:midi>instrument:playKick' })
  expect(readMeta(cut).meta?.midi?.midi).toEqual({ channel: 3 })
  expect(readMeta(run(cut, { type: 'delete', node: 'midi:midi' })).meta?.midi).toBeUndefined()

  expect(isMetaEdit({ type: 'add', nodeType: 'MidiIn' })).toBe(true)
  expect(isMetaEdit({ type: 'connect', from: 'midi:midi', to: 'x' })).toBe(true)
  expect(isMetaEdit({ type: 'setParam', node: 'midi:midi', param: 'channel', value: 1 })).toBe(true)
})

test('deleting an instrument leaves the MIDI inputs that played it with none', () => {
  const alone = `/** @instrument */\nconst playKick = (time) => {};\n/** @instrument */\nconst playBass = (time) => {};\n`
  const document = `${alone}/* @wada\n{\n  "midi": { "m": { "channel": 2, "instruments": ["playKick", "playBass"] } }\n}\n*/\n`
  const next = run(document, { type: 'delete', node: 'instrument:playKick' })
  expect(readMeta(next).meta?.midi).toEqual({ m: { channel: 2, instruments: ['playBass'] } })
})

test('a MIDI list that is not objects breaks the block', () => {
  const document = `${drums}/* @wada\n{ "midi": { "m": { "channel": "x" } } }\n*/\n`
  expect(readMeta(document).error).toMatch(/"midi" must give an object/)
})

test('the device of a MIDI input is set by name, and nothing is all of them', () => {
  const added = run(drums, { type: 'add', nodeType: 'MidiIn' })
  const set = run(added, {
    type: 'setProp',
    node: 'midi:midi',
    prop: 'device',
    value: 'Keystation',
  })
  expect(readMeta(set).meta?.midi?.midi).toEqual({ device: 'Keystation' })
  expect(eventsOf(set).nodes.find((n) => n.id === 'midi:midi')?.event).toEqual({
    kind: 'midi',
    channel: 0,
    device: 'Keystation',
  })
  expect(
    readMeta(run(set, { type: 'setProp', node: 'midi:midi', prop: 'device', value: '' })).meta?.midi
      ?.midi,
  ).toEqual({})
  expect(refused(set, { type: 'setProp', node: 'midi:midi', prop: 'channel', value: 'x' })).toMatch(
    /no channel/,
  )
  expect(isMetaEdit({ type: 'setProp', node: 'midi:midi', prop: 'device', value: '' })).toBe(true)
})

test('a MIDI output takes notes from keyboards, pads and MIDI inputs, and is edited in the block alone', () => {
  const withOut = run(run(drums, { type: 'add', nodeType: 'MidiOut' }), {
    type: 'add',
    nodeType: 'Pad',
  })
  expect(readMeta(withOut).meta?.midiOut).toEqual({ out: {} })
  expect(eventsOf(withOut).nodes.find((n) => n.id === 'midiout:out')).toMatchObject({
    type: 'MidiOut',
    inputs: 1,
    outputs: 0,
    event: { kind: 'midiOut', channel: 1, device: '' },
  })
  const cabled = run(withOut, { type: 'connect', from: 'pad:pad', to: 'midiout:out' })
  expect(readMeta(cabled).meta?.pads?.pad).toEqual({ instruments: ['midiout:out'] })
  expect(eventsOf(cabled).edges.at(-1)).toMatchObject({ id: 'pad:pad>midiout:out' })
  // the instruments are not touched by it
  expect(refused(cabled, { type: 'connect', from: 'pad:pad', to: 'midiout:out' })).toBe(
    'already connected',
  )
  const tuned = run(
    run(cabled, { type: 'setParam', node: 'midiout:out', param: 'channel', value: 99 }),
    { type: 'setProp', node: 'midiout:out', prop: 'device', value: 'Synth' },
  )
  expect(readMeta(tuned).meta?.midiOut).toEqual({ out: { channel: 16, device: 'Synth' } })
  // channel 1 is the default and is not written, and there is no channel 0
  const first = run(tuned, { type: 'setParam', node: 'midiout:out', param: 'channel', value: 0 })
  expect(readMeta(first).meta?.midiOut?.out).toEqual({ device: 'Synth' })
  const cut = run(cabled, { type: 'disconnect', edge: 'pad:pad>midiout:out' })
  expect(readMeta(cut).meta?.pads?.pad).toEqual({})
  // deleting it takes it out of what played it
  const gone = run(cabled, { type: 'delete', node: 'midiout:out' })
  expect(readMeta(gone).meta?.midiOut).toBeUndefined()
  expect(readMeta(gone).meta?.pads?.pad).toEqual({})
  // a sequence can not send notes out yet, and an instrument takes none
  expect(
    refused(withOut, { type: 'connect', from: 'midiout:out', to: 'instrument:playKick' }),
  ).toMatch(/notes go from/)
  expect(isMetaEdit({ type: 'add', nodeType: 'MidiOut' })).toBe(true)
  expect(isMetaEdit({ type: 'connect', from: 'midiout:out', to: 'x' })).toBe(true)
})

test('a MIDI monitor takes notes from any sender, with many cables to and from a sender', () => {
  let document = run(drums, { type: 'add', nodeType: 'MidiMonitor' })
  document = run(document, { type: 'add', nodeType: 'MidiOut' })
  document = run(document, { type: 'add', nodeType: 'MidiIn' })
  expect(readMeta(document).meta?.monitors).toEqual({ monitor: {} })
  expect(eventsOf(document).nodes.find((n) => n.id === 'monitor:monitor')).toMatchObject({
    type: 'MidiMonitor',
    inputs: 1,
    outputs: 0,
    event: { kind: 'monitor', mode: 'roll' },
  })
  for (const to of ['monitor:monitor', 'midiout:out', 'instrument:playKick'])
    document = run(document, { type: 'connect', from: 'midi:midi', to })
  expect(readMeta(document).meta?.midi?.midi?.instruments).toEqual([
    'monitor:monitor',
    'midiout:out',
    'playKick',
  ])
  expect(eventsOf(document).edges.map((e) => e.id)).toEqual(
    expect.arrayContaining([
      'midi:midi>monitor:monitor',
      'midi:midi>midiout:out',
      'midi:midi>instrument:playKick',
    ]),
  )
  expect(
    refused(document, { type: 'connect', from: 'monitor:monitor', to: 'midiout:out' }),
  ).toMatch(/notes go from/)
  const cut = run(document, { type: 'disconnect', edge: 'midi:midi>monitor:monitor' })
  expect(readMeta(cut).meta?.midi?.midi?.instruments).toEqual(['midiout:out', 'playKick'])
  const gone = run(document, { type: 'delete', node: 'monitor:monitor' })
  expect(readMeta(gone).meta?.monitors).toBeUndefined()
  expect(readMeta(gone).meta?.midi?.midi?.instruments).toEqual(['midiout:out', 'playKick'])
  expect(isMetaEdit({ type: 'add', nodeType: 'MidiMonitor' })).toBe(true)
})

test('a monitor shows a roll, or info with the name of the chord, which is kept in the block', () => {
  const added = run(drums, { type: 'add', nodeType: 'MidiMonitor' })
  const info = run(added, { type: 'setProp', node: 'monitor:monitor', prop: 'mode', value: 'info' })
  expect(readMeta(info).meta?.monitors).toEqual({ monitor: { mode: 'info' } })
  expect(eventsOf(info).nodes.find((n) => n.id === 'monitor:monitor')?.event).toEqual({
    kind: 'monitor',
    mode: 'info',
  })
  // the roll is the default, and is not written
  const back = run(info, { type: 'setProp', node: 'monitor:monitor', prop: 'mode', value: 'roll' })
  expect(readMeta(back).meta?.monitors).toEqual({ monitor: {} })
  expect(
    refused(added, { type: 'setProp', node: 'monitor:monitor', prop: 'mode', value: 'x' }),
  ).toMatch(/roll or info/)
  const broken = `${drums}/* @wada\n{ "monitors": { "m": { "mode": "x" } } }\n*/\n`
  expect(readMeta(broken).error).toMatch(/"monitors" must give/)
})

test('a keyboard or pad takes notes from other senders, and passes them on unless thru is off', () => {
  let document = run(drums, { type: 'add', nodeType: 'Keyboard' })
  document = run(document, { type: 'add', nodeType: 'Keyboard' })
  document = run(document, { type: 'add', nodeType: 'Pad' })
  document = run(document, { type: 'add', nodeType: 'MidiIn' })
  const [first, second] = Object.keys(readMeta(document).meta!.keyboards!).map(
    (n) => `keyboard:${n}`,
  )
  expect(eventsOf(document).nodes.find((n) => n.id === first)).toMatchObject({
    inputs: 1,
    outputs: 1,
    event: { kind: 'keyboard', thru: true },
  })
  expect(eventsOf(document).nodes.find((n) => n.id === 'pad:pad')?.event).toMatchObject({
    thru: true,
  })
  document = run(document, { type: 'connect', from: 'midi:midi', to: first! })
  document = run(document, { type: 'connect', from: 'pad:pad', to: first! })
  document = run(document, { type: 'connect', from: first!, to: second! })
  document = run(document, { type: 'connect', from: second!, to: 'instrument:playKick' })
  expect(readMeta(document).meta?.midi?.midi?.instruments).toEqual([first])
  expect(eventsOf(document).edges.map((e) => e.id)).toEqual(
    expect.arrayContaining([
      `midi:midi>${first}`,
      `${first}>${second}`,
      `${second}>instrument:playKick`,
    ]),
  )
})

test('notes may not go round in a loop', () => {
  let document = run(drums, { type: 'add', nodeType: 'Keyboard' })
  document = run(document, { type: 'add', nodeType: 'Keyboard' })
  const [a, b] = Object.keys(readMeta(document).meta!.keyboards!).map((n) => `keyboard:${n}`)
  document = run(document, { type: 'connect', from: a!, to: b! })
  expect(refused(document, { type: 'connect', from: b!, to: a! })).toMatch(/loop/)
})

test('thru is kept in the block only when it is off', () => {
  const added = run(drums, { type: 'add', nodeType: 'Keyboard' })
  const off = run(added, { type: 'setProp', node: 'keyboard:keys', prop: 'thru', value: false })
  expect(readMeta(off).meta?.keyboards?.keys).toMatchObject({ thru: false })
  expect(eventsOf(off).nodes.find((n) => n.id === 'keyboard:keys')?.event).toMatchObject({
    thru: false,
  })
  const on = run(off, { type: 'setProp', node: 'keyboard:keys', prop: 'thru', value: true })
  expect(readMeta(on).meta?.keyboards?.keys).not.toHaveProperty('thru')
  const pad = run(added, { type: 'add', nodeType: 'Pad' })
  const padOff = run(pad, { type: 'setProp', node: 'pad:pad', prop: 'thru', value: false })
  expect(readMeta(padOff).meta?.pads?.pad).toMatchObject({ thru: false })
  expect(
    refused(added, { type: 'setProp', node: 'keyboard:keys', prop: 'thru', value: 'x' }),
  ).toMatch(/on or off/)
  const broken = `${drums}/* @wada\n{ "pads": { "p": { "thru": 1 } } }\n*/\n`
  expect(readMeta(broken).error).toMatch(/"pads" must give/)
})

test('deleting a keyboard cuts the cables that came to it', () => {
  let document = run(drums, { type: 'add', nodeType: 'Keyboard' })
  document = run(document, { type: 'add', nodeType: 'Pad' })
  document = run(document, { type: 'connect', from: 'pad:pad', to: 'keyboard:keys' })
  expect(readMeta(document).meta?.pads?.pad?.instruments).toEqual(['keyboard:keys'])
  const gone = run(document, { type: 'delete', node: 'keyboard:keys' })
  expect(readMeta(gone).meta?.keyboards).toBeUndefined()
  expect(readMeta(gone).meta?.pads?.pad?.instruments).toBeUndefined()
})

test('a sequence sends its notes to monitors, MIDI outputs, keyboards and pads, with the cables in the block', () => {
  let document = run(drums, { type: 'add', nodeType: 'MidiMonitor' })
  document = run(document, { type: 'add', nodeType: 'MidiOut' })
  document = run(document, { type: 'add', nodeType: 'Keyboard' })
  for (const to of ['monitor:monitor', 'midiout:out', 'keyboard:keys'])
    document = run(document, { type: 'connect', from: 'clip:beat', to })
  // the code is not touched: the cables of the code are the instruments that play
  expect(document.startsWith(drums)).toBe(true)
  expect(readMeta(document).meta?.clips).toEqual({
    beat: { instruments: ['monitor:monitor', 'midiout:out', 'keyboard:keys'] },
  })
  const ids = eventsOf(document).edges.map((e) => e.id)
  expect(ids).toEqual(
    expect.arrayContaining([
      'clip:beat>monitor:monitor',
      'clip:beat>midiout:out',
      'clip:beat>keyboard:keys',
      'clip:beat>instrument:playKick',
    ]),
  )
  // one that is not in the graph (any more) is not a cable
  const lost = document.replace('"midiout:out"', '"midiout:gone"')
  expect(eventsOf(lost).edges.map((e) => e.id)).not.toContain('clip:beat>midiout:gone')
  // loops and notes into an instrument of the code are as for the other senders
  expect(
    refused(document, { type: 'connect', from: 'keyboard:keys', to: 'clip:beat' }),
  ).toBeDefined()
  expect(refused(document, { type: 'connect', from: 'clip:beat', to: 'monitor:monitor' })).toMatch(
    /already/,
  )
  const cut = run(document, { type: 'disconnect', edge: 'clip:beat>monitor:monitor' })
  expect(readMeta(cut).meta?.clips?.beat?.instruments).toEqual(['midiout:out', 'keyboard:keys'])
  // the last cable takes the entry with it
  let none = cut
  for (const to of ['midiout:out', 'keyboard:keys'])
    none = run(none, { type: 'disconnect', edge: `clip:beat>${to}` })
  expect(readMeta(none).meta?.clips).toBeUndefined()
  // a node that is deleted is taken out of it, and so is the sequence
  const gone = run(document, { type: 'delete', node: 'midiout:out' })
  expect(readMeta(gone).meta?.clips?.beat?.instruments).toEqual([
    'monitor:monitor',
    'keyboard:keys',
  ])
  const without = run(document, { type: 'delete', node: 'clip:beat' })
  expect(readMeta(without).meta?.clips).toBeUndefined()
})

test('a pattern written as an array of voices is read as one pattern with commas', () => {
  const code = `import { Clock, play } from "@wada-wada/runtime";
const ctx = new AudioContext();
const clock = new Clock(ctx);
/** @instrument */
const playBass = (time) => {};
const two = play(["c4 e4", "g2", \`a2 ~\`], playBass, { clock });
const bad = play(["c4", name], playBass, { clock });
`
  const clips = eventsOf(code).nodes.filter((n) => n.type === 'Clip')
  expect(clips.map((n) => n.event)).toEqual([
    { kind: 'clip', name: 'c4 e4, g2, a2 ~', pattern: 'c4 e4, g2, a2 ~', autostart: true },
    { kind: 'clip', name: '', pattern: undefined, autostart: true },
  ])
  // the edits that need the words see them
  expect(eventsOf(code).edges.map((e) => e.id)).toContain('clip:two>instrument:playBass')
})

const player = `import { Clock, play } from "@wada-wada/runtime";
const ctx = new AudioContext();
const clock = new Clock(ctx);
const hit = (time) => {};
const a = play("hit*2", { hit }, { clock, name: "a" });
const b = play("hit", { hit }, { clock, autostart: false });
const c = play("hit", { hit });
const d = play("hit");
`

test('a sequence starts by itself unless its options say autostart is false', () => {
  const found = graphOf(player).nodes.filter((n) => n.type === 'Clip')
  expect(found.map((n) => [n.id, (n.event as { autostart: boolean }).autostart])).toEqual([
    ['clip:a', true],
    ['clip:b', false],
    ['clip:c', true],
    ['clip:d', true],
  ])
})

const set = (document: string, node: string, value: boolean) =>
  run(document, { type: 'setProp', node, prop: 'autostart', value })

test('autostart is written into the options of play, and off is the only thing written', () => {
  // into the options that are there, before what they have
  expect(set(player, 'clip:a', false)).toContain('{ autostart: false, clock, name: "a" }')
  // after the voices, where there are no options, and with none the voices are none
  expect(set(player, 'clip:c', false)).toContain(
    'const c = play("hit", { hit }, { autostart: false });',
  )
  expect(set(player, 'clip:d', false)).toContain(
    'const d = play("hit", null, { autostart: false });',
  )
  // the value that was there is changed
  expect(set(player, 'clip:b', true)).toContain('{ clock, autostart: true }')
  // on is the way it is without it
  expect(set(player, 'clip:a', true)).toBe(player)
  expect(set(player, 'clip:c', true)).toBe(player)
  expect(isMetaEdit({ type: 'setProp', node: 'clip:a', prop: 'autostart', value: false })).toBe(
    false,
  )
  expect(refused(player, { type: 'setProp', node: 'clip:a', prop: 'quantize', value: 1 })).toMatch(
    /no quantize/,
  )
  expect(refused(player, { type: 'setProp', node: 'clip:a', prop: 'autostart', value: 1 })).toMatch(
    /on or off/,
  )
})

test('adding a transport writes a tagged const and the import, and deleting it takes both lines of it away', () => {
  const empty = `const ctx = new AudioContext();\n`
  const added = run(empty, { type: 'add', nodeType: 'Transport' })
  expect(added).toContain(`import { createTransport } from "@wada-wada/runtime";`)
  expect(added).toContain(
    `/** @transport */\nconst transport = createTransport(ctx, { bpm: 120, signature: [4, 4] });`,
  )
  expect(eventsOf(added).nodes.map((n) => n.id)).toEqual(['transport:transport'])
  // a second one has its own name and no second import
  const twice = run(added, { type: 'add', nodeType: 'Transport' })
  expect(twice.match(/import \{ createTransport \}/g)).toHaveLength(1)
  expect(eventsOf(twice).nodes.map((n) => n.id)).toEqual([
    'transport:transport',
    'transport:transport2',
  ])
  // the import stays for others, and the lines of the one that is deleted go
  const gone = run(twice, { type: 'delete', node: 'transport:transport2' })
  expect(gone).not.toContain('transport2')
  expect(eventsOf(gone).nodes.map((n) => n.id)).toEqual(['transport:transport'])
  expect(refused('const a = 1;', { type: 'add', nodeType: 'Transport' })).toContain('AudioContext')
})

test('a transport that the code uses elsewhere is not deleted', () => {
  const used = `const ctx = new AudioContext();\n/** @transport */\nconst t = createTransport(ctx, {});\nt.play();\n`
  expect(refused(used, { type: 'delete', node: 'transport:t' })).toContain('also used on line 4')
})

const SONG = `import { createTransport, play } from "https://cdn.jsdelivr.net/npm/@wada-wada/runtime/index.min.js";
import { loadJig } from "https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js";
const ctx = new AudioContext();
/** @transport */
const song = createTransport(ctx, { bpm: 90 });
/** @transport */
const other = createTransport(ctx, { bpm: 60 });
const beat = await loadJig(ctx, "https://x/beat/", { transport: song });
const bass = await loadJig(ctx, "https://x/bass/");
const lead = play("a b", null, { transport: other, name: "lead" });
const pad = play("c", null);
`

/** The graph that a document has, with the Jigs that the run would have made. */
const withJigs = (document: string): Graph => {
  const base = emptyGraph()
  for (const id of ['beat', 'bass']) {
    base.nodes.push({
      id,
      key: id,
      type: 'JigNode',
      instances: { created: 1, alive: 1, started: 0, ended: 0 },
      params: {},
      props: {},
    })
  }
  return withEvents(base, document)
}
const refusedWired = (document: string, edit: Edit) => {
  try {
    editChanges(document, withJigs(document), edit)
  } catch (error) {
    return (error as Error).message
  }
}
const wired = (document: string, edit: Edit) =>
  applyChanges(document, editChanges(document, withJigs(document), edit))

test('a transport has a cable to what follows it, from the option transport of the call, with ports of the clock', () => {
  const { edges } = eventsOf(SONG)
  expect(edges.map((e) => [e.id, e.outPort, e.inPort])).toEqual([
    ['transport:song>beat', 'out:clock', 'in:clock'],
    ['transport:other>clip:lead', 'out:clock', 'in:clock'],
  ])
  expect(edges.every((e) => e.kind === 'event')).toBe(true)
  expect(SONG.slice(edges[0]!.sources[0]!.start, edges[0]!.sources[0]!.end)).toBe('transport: song')
})

test('a cable from a transport writes the option: into the options that there are, as a new one, or by a new argument', () => {
  const lead = wired(SONG, { type: 'connect', from: 'transport:song', to: 'clip:pad' })
  expect(lead).toContain('const pad = play("c", null, { transport: song });')
  const bass = wired(SONG, { type: 'connect', from: 'transport:other', to: 'bass' })
  expect(bass).toContain('loadJig(ctx, "https://x/bass/", { transport: other });')
  // into options that are written out
  const named = wired(SONG, { type: 'connect', from: 'transport:song', to: 'clip:lead' })
  // a follower follows one: the other is replaced
  expect(named).toContain('play("a b", null, { transport: song, name: "lead" })')
  expect(eventsOf(named).edges.map((e) => e.id)).toEqual([
    'transport:song>beat',
    'transport:song>clip:lead',
  ])
})

test('a cable that is there, a follower that the code does not make plainly, and a transport below it, are refused', () => {
  expect(refusedWired(SONG, { type: 'connect', from: 'transport:song', to: 'beat' })).toBe(
    'already connected',
  )
  expect(
    refusedWired(SONG, { type: 'connect', from: 'transport:song', to: 'instrument:nothing' }),
  ).toContain('no node')
  const below =
    SONG.replace(/\/\*\* @transport \*\/\nconst song[^\n]*\n/, '') +
    '/** @transport */\nconst song = createTransport(ctx, { bpm: 90 });\n'
  expect(refusedWired(below, { type: 'connect', from: 'transport:song', to: 'bass' })).toContain(
    'declared below',
  )
})

test('taking the cable away takes the option out, and the options that are then empty with it', () => {
  const onlyOne = wired(SONG, { type: 'disconnect', edge: 'transport:song>beat' })
  expect(onlyOne).toContain('const beat = await loadJig(ctx, "https://x/beat/");')
  const kept = wired(SONG, { type: 'disconnect', edge: 'transport:other>clip:lead' })
  expect(kept).toContain('play("a b", null, { name: "lead" })')
  expect(eventsOf(kept).edges).toHaveLength(1)
  // first of several, and last of several
  const several = `${SONG}const more = play("d", null, { name: "m", transport: song });\n`
  expect(wired(several, { type: 'disconnect', edge: 'transport:song>clip:more' })).toContain(
    'play("d", null, { name: "m" })',
  )
})

test('a transport that starts with another has a cable from it, written as startWith', () => {
  const doc = `${SONG}other.startWith(song, { quantize: 'beat' });\n`
  const { edges } = eventsOf(doc)
  const t = edges.find((e) => e.id === 'transport:song>transport:other')!
  expect([t.outPort, t.inPort]).toEqual(['out:clock', 'in:clock'])
  expect(doc.slice(t.sources[0]!.start, t.sources[0]!.end)).toBe(
    "other.startWith(song, { quantize: 'beat' });",
  )
})

test('a cable from a transport to another writes startWith after both, and taking it away removes the line', () => {
  const made = wired(SONG, { type: 'connect', from: 'transport:song', to: 'transport:other' })
  expect(made).toContain('other.startWith(song);')
  expect(made.indexOf('other.startWith(song);')).toBeGreaterThan(made.indexOf('const other ='))
  expect(eventsOf(made).edges.map((e) => e.id)).toContain('transport:song>transport:other')
  const gone = wired(made, { type: 'disconnect', edge: 'transport:song>transport:other' })
  expect(gone).toBe(SONG)
})

test('a transport does not start with itself, twice with the same one, or in a loop', () => {
  const made = wired(SONG, { type: 'connect', from: 'transport:song', to: 'transport:other' })
  const attempt = (from: string, to: string, doc = made) =>
    refusedWired(doc, { type: 'connect', from, to })
  expect(attempt('transport:song', 'transport:song')).toContain('itself')
  expect(attempt('transport:song', 'transport:other')).toBe('already connected')
  expect(attempt('transport:other', 'transport:song')).toContain('loop')
})

test('an analyser of the code shows what the block says', () => {
  const node = { id: 'scope', type: 'AnalyserNode' } as Graph['nodes'][number]
  const of = (document: string) =>
    withEvents({ nodes: [node], edges: [] }, document).nodes.find((n) => n.id === 'scope')
  expect(of('')?.shows).toBe('wave')
  const block = '/* @wada\n{ "analysers": { "scope": { "mode": "spectrum" } } }\n*/\n'
  expect(of(block)?.shows).toBe('spectrum')
  expect(of(block)?.event).toBeUndefined()
})
