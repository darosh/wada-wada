// A node added to a running example does not run it again, also when it was warmed up first, as the app does.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import formant from '../../../../examples/formant.js?raw'
import { fromClick } from '../../../../packages/sandbox/tests/browser/click.ts'
import { Session } from '../../src/session.svelte.ts'
import { Workspace } from '../../src/workspace.svelte.ts'

let session: Session | undefined
afterEach(() => session?.stop())

test('an oscillator added to the formant example while it plays is no new run, after a warm-up too', async () => {
  session = new Session()
  const w = new Workspace(session, formant)
  // the app finds the graph before the run
  await session.warmup(formant)
  await fromClick(() => void session!.run(formant, false, true))
  await vi.waitFor(() => expect(session!.ready).toBe(true), 15_000)
  const runs = session.restarts
  const id = w.addNode('OscillatorNode', 'user')
  expect(id).toBeTruthy()
  await vi.waitFor(() => expect(session!.graph.nodes.some((n) => n.id === id)).toBe(true), 10_000)
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  expect(session.restarts).toBe(runs)
  expect(session.source).toBe(w.code)
  // the example goes on: its own nodes are still there, and nothing was reported as wrong
  expect(session.graph.nodes.some((n) => n.id === 'osc')).toBe(true)
  expect(session.errors).toEqual([])
  // the app then places the node in a cell, which is the metadata block: that does not run it again
  expect(w.apply({ type: 'place', cells: { [id!]: [3, 3] } }, 'user')).toBe(true)
  await vi.waitFor(() => expect(session!.source).toBe(w.code), 5_000)
  await vi.waitFor(() => expect(session!.ready).toBe(true), 10_000)
  expect(session.restarts).toBe(runs)
}, 60_000)

const block = `/* @wada
{ "version": 2, "cells": { "osc": [0, 0], "gain": [2, 0], "destination": [4, 0] } }
*/
`

test('a node added and wired in is no new run when blank lines and the layout block follow the code', async () => {
  const { act } = await import('../../src/agent/act.ts')
  const code = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 220 })
const gain = new GainNode(ctx, { gain: 0.2 })
osc.connect(gain)
gain.connect(ctx.destination)
osc.start()

${block}`
  session = new Session()
  const w = new Workspace(session, code)
  await session.warmup(code)
  await fromClick(() => void session!.run(code, false, true))
  await vi.waitFor(() => expect(session!.ready).toBe(true), 15_000)
  const runs = session.restarts
  const result = await act(w, {
    steps: [
      { action: 'add', nodeType: 'DelayNode' },
      { action: 'connect', from: 'osc', to: 'delay' },
      { action: 'connect', from: 'delay', to: 'gain' },
    ],
  })
  expect(result).toMatchObject({ ok: true, steps: [{ ok: true }, { ok: true }, { ok: true }] })
  expect(session.restartReason).toBe('')
  expect(session.restarts).toBe(runs)
  expect(session.graph.edges.some((e) => e.id === 'delay>gain')).toBe(true)
}, 60_000)

test('after a statement added in the middle, numbers, cables and a new run still go where they should', async () => {
  const code = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 220 })
const gain = new GainNode(ctx, { gain: 0.2 })
osc.connect(gain)
gain.connect(ctx.destination)
setInterval(() => gain.gain.setValueAtTime(0.25, ctx.currentTime), 30)
osc.start()
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  // as the app: what the warm-up found is under the graph of the run, and has to follow
  await made.warmup(code)
  await fromClick(() => void made.run(code, false, true))
  await vi.waitFor(() => expect(made.ready).toBe(true), 15_000)
  const runs = made.restarts
  const ready = () => vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  // above the timer, whose numbers are then not the first of their kind any more
  const added = code.replace(
    'osc.connect(gain)\n',
    `const low = new OscillatorNode(ctx, { frequency: 55 })
setInterval(() => low.detune.setValueAtTime(100, ctx.currentTime), 30)
low.start()
low.connect(gain)
osc.connect(gain)
`,
  )
  // a timer is not a statement that can go anywhere: it runs it again
  expect(w.setSource(added)).toEqual({ ok: true })
  await vi.waitFor(() => expect(made.restarts).toBe(runs + 1), 5000)
  await ready()
  const restarts = made.restarts
  const between = w.code.replace(
    'osc.connect(gain)\n',
    'const third = new OscillatorNode(ctx, { frequency: 330 })\nthird.connect(gain)\nthird.start()\nosc.connect(gain)\n',
  )
  expect(w.setSource(between)).toEqual({ ok: true })
  await ready()
  await vi.waitFor(() => expect(made.live.third?.params.frequency?.value).toBe(330), 5000)
  // the timer of the gain reads its number from the new text, though it was added above it
  expect(w.setSource(w.code.replace('0.25', '0.5'))).toEqual({ ok: true })
  await vi.waitFor(() => expect(made.live.gain?.params.gain?.value).toBe(0.5), 5000)
  expect(made.live.low?.params.detune?.value).toBe(100)
  // a number of an added statement
  expect(w.apply({ type: 'setParam', node: 'third', param: 'frequency', value: 440 })).toBe(true)
  await vi.waitFor(() => expect(made.live.third?.params.frequency?.value).toBe(440), 5000)
  expect(made.restarts).toBe(restarts)
  expect(made.errors).toEqual([])
  // a run from there numbers everything anew, and has the same graph
  const keys = () => [...made.graph.nodes, ...made.graph.edges].map((x) => x.id).toSorted()
  const before = keys()
  expect(new Set(before).size).toBe(before.length)
  made.stop()
  await fromClick(() => void made.run(w.code, false, true))
  await ready()
  expect(keys()).toEqual(before)
}, 60_000)

/** What the sandbox holds of the graph of the browser: the cables and the gates on them. */
async function held(made: Session) {
  // the counts come with the live values, a little after a change
  await new Promise((resolve) => setTimeout(resolve, 400))
  const { connections, gates } = made.live.destination!.engine!
  return { connections, gates }
}

/** The same of a fresh run of the text. */
async function fresh(code: string) {
  const other = new Session()
  await fromClick(() => void other.run(code, false, true))
  await vi.waitFor(() => expect(other.ready).toBe(true), 15_000)
  const found = await held(other)
  other.stop()
  return found
}

test('a node taken out of what plays is gone from the graph, and comes back with undo', async () => {
  const code = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 220 })
const gain = new GainNode(ctx, { gain: 0.2 })
const echo = new DelayNode(ctx, { delayTime: 0.3 })
const wet = new GainNode(ctx, { gain: 0.4 })
osc.connect(gain)
gain.connect(echo).connect(wet).connect(ctx.destination)
gain.connect(ctx.destination)
osc.start()
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await made.warmup(code)
  await fromClick(() => void made.run(code, false, true))
  await vi.waitFor(() => expect(made.ready).toBe(true), 15_000)
  const runs = made.restarts
  const ready = () => vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  const ids = () => [...made.graph.nodes, ...made.graph.edges].map((x) => x.id).toSorted()
  const all = ids()
  // a node in the middle of a chain
  expect(w.apply({ type: 'delete', node: 'echo' })).toBe(true)
  await ready()
  expect(ids().filter((id) => id.includes('echo'))).toEqual([])
  // what the page shows comes from the text: what plays has to have let go of the cables too
  expect(await held(made)).toEqual(await fresh(w.code))
  expect(w.undo()).toBe(true)
  await ready()
  expect(ids()).toEqual(all)
  expect(await held(made)).toEqual(await fresh(w.code))
  // an add and its undo, and the same again
  for (let i = 0; i < 2; i++) {
    const id = w.addNode('OscillatorNode', 'user')!
    await ready()
    expect(made.graph.nodes.map((n) => n.id)).toContain(id)
    expect(w.undo()).toBe(true)
    await ready()
    expect(ids()).toEqual(all)
  }
  expect(await held(made)).toEqual(await fresh(w.code))
  expect(made.restarts).toBe(runs)
  expect(made.errors).toEqual([])
  made.stop()
  await fromClick(() => void made.run(w.code, false, true))
  await ready()
  expect(ids()).toEqual(all)
}, 60_000)

test('undo held down, with no wait between, leaves what plays as the text says', async () => {
  const code = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 220 })
const gain = new GainNode(ctx, { gain: 0.2 })
osc.connect(gain)
gain.connect(ctx.destination)
osc.start()
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await fromClick(() => void made.run(code, false, true))
  const ready = () => vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  await ready()
  const ids = () => [...made.graph.nodes, ...made.graph.edges].map((x) => x.id).toSorted()
  const all = ids()
  const id = w.addNode('OscillatorNode', 'user')!
  await ready()
  expect(w.apply({ type: 'connect', from: id, to: 'gain' })).toBe(true)
  await ready()
  expect(w.apply({ type: 'delete', node: id })).toBe(true)
  await ready()
  expect(w.undo()).toBe(true)
  expect(w.undo()).toBe(true)
  expect(w.undo()).toBe(true)
  expect(w.code).toBe(code)
  await new Promise((resolve) => setTimeout(resolve, 1500))
  await ready()
  expect(made.source).toBe(code)
  expect(ids()).toEqual(all)
  expect(await held(made)).toEqual(await fresh(code))
  expect(made.errors).toEqual([])
}, 60_000)

test('a composite is taken apart with all that its class made, and made again', async () => {
  const code = `const ctx = new AudioContext()
const osc = new OscillatorNode(ctx, { frequency: 220 })
const gain = new GainNode(ctx, { gain: 0.2 })
osc.connect(gain)
gain.connect(ctx.destination)
osc.start()
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await made.warmup(code)
  await fromClick(() => void made.run(code, false, true))
  const ready = () => vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  await ready()
  const runs = made.restarts
  const ids = () => [...made.graph.nodes, ...made.graph.edges].map((x) => x.id).toSorted()
  const all = ids()
  const bare = await held(made)
  const id = w.addNode('CompositeSource', 'user')!
  await ready()
  expect(w.apply({ type: 'connect', from: id, to: 'gain' })).toBe(true)
  await ready()
  const full = ids()
  const wired = await held(made)
  expect(wired.connections).toBeGreaterThan(bare.connections + 10)
  // the node goes, its class stays
  expect(w.apply({ type: 'delete', node: id })).toBe(true)
  await ready()
  expect(ids()).toEqual(all)
  expect(await held(made)).toEqual(bare)
  expect(w.undo()).toBe(true)
  await ready()
  expect(ids()).toEqual(full)
  expect(await held(made)).toEqual(wired)
  // back to before it was there: the class goes too
  expect(w.undo()).toBe(true)
  await ready()
  expect(w.undo()).toBe(true)
  await ready()
  expect(w.code).toBe(code)
  expect(ids()).toEqual(all)
  expect(await held(made)).toEqual(bare)
  expect(made.restarts).toBe(runs)
  expect(made.errors).toEqual([])
}, 60_000)

test('a composite that was there when the patch started is taken apart too', async () => {
  const bare = `const ctx = new AudioContext()
const gain = new GainNode(ctx, { gain: 0.2 })
gain.connect(ctx.destination)
`
  const code = `${bare}class Voice extends GainNode {
  constructor(context) {
    super(context)
    const osc = new OscillatorNode(context, { frequency: 220 })
    const level = new GainNode(context, { gain: 0.5 })
    osc.connect(level).connect(this)
    osc.start()
  }
}
const voice = new Voice(ctx)
voice.connect(gain)
`
  const expected = await fresh(bare)
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await made.warmup(code)
  await fromClick(() => void made.run(code, false, true))
  await vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  const runs = made.restarts
  expect((await held(made)).connections).toBeGreaterThan(expected.connections)
  expect(w.apply({ type: 'delete', node: 'voice' })).toBe(true)
  await vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  expect(await held(made)).toEqual(expected)
  expect(made.restarts).toBe(runs)
  expect(made.errors).toEqual([])
}, 60_000)

test('a clip that is added plays on its clock, and stops when it is taken out', async () => {
  const code = `const ctx = new AudioContext()
const gain = new GainNode(ctx, { gain: 0.2 })
gain.connect(ctx.destination)
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await made.warmup(code)
  await fromClick(() => void made.run(code, false, true))
  const ready = () => vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  await ready()
  const runs = made.restarts
  const clips = (n: number) => vi.waitFor(() => expect(made.clips.length).toBe(n), 5000)
  for (let round = 0; round < 2; round++) {
    expect(w.addNode('Clip', 'user')).toBe('clip:sequence')
    await ready()
    await clips(1)
    await vi.waitFor(() => expect(made.clips[0]!.state).toBe('playing'), 5000)
    expect(w.addNode('Clip', 'user')).toBe('clip:sequence2')
    await ready()
    await clips(2)
    expect(w.apply({ type: 'delete', node: 'clip:sequence' })).toBe(true)
    await ready()
    await clips(1)
    expect(w.undo()).toBe(true)
    await ready()
    await clips(2)
    expect(w.undo()).toBe(true)
    await ready()
    expect(w.undo()).toBe(true)
    await ready()
    await clips(0)
    expect(w.code).toBe(code)
  }
  expect(made.restarts).toBe(runs)
  expect(made.errors).toEqual([])
}, 60_000)

test('an instrument that is added can be played, shows what it makes, and goes again', async () => {
  const code = `const ctx = new AudioContext()
const gain = new GainNode(ctx, { gain: 0.2 })
gain.connect(ctx.destination)
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await made.warmup(code)
  await fromClick(() => void made.run(code, false, true))
  const ready = () => vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  await ready()
  const runs = made.restarts
  const before = made.graph.nodes.length
  for (let round = 0; round < 2; round++) {
    expect(w.addNode('Instrument', 'user')).toBe('instrument:playVoice')
    await ready()
    expect(made.instruments.map((i) => i.name)).toEqual(['playVoice'])
    // itself, its oscillator and its envelope
    await vi.waitFor(() => expect(made.graph.nodes.length).toBe(before + 3), 10_000)
    await made.play('playVoice', { note: 60 })
    expect(w.undo()).toBe(true)
    await ready()
    expect(made.instruments).toEqual([])
    await vi.waitFor(() => expect(made.graph.nodes.length).toBe(before), 10_000)
  }
  expect(made.restarts).toBe(runs)
  expect(made.errors).toEqual([])
}, 60_000)

test('a clip made anew by an edit of its line keeps its own button', async () => {
  const code = `const ctx = new AudioContext()
const gain = new GainNode(ctx, { gain: 0.2 })
gain.connect(ctx.destination)
`
  const made = (session = new Session())
  const w = new Workspace(made, code)
  await made.warmup(code)
  await fromClick(() => void made.run(code, false, true))
  const ready = () => vi.waitFor(() => expect(made.ready).toBe(true), 10_000)
  await ready()
  for (const type of ['Instrument', 'Clip', 'Clip'] as const) {
    w.addNode(type, 'user')
    await ready()
  }
  const id = (node: string) => made.live[node]!.clip!.id
  await vi.waitFor(() => expect(id('clip:sequence2')).toBeGreaterThan(id('clip:sequence')), 5000)
  made.clip(id('clip:sequence'), 'stop')
  await vi.waitFor(() => expect(made.live['clip:sequence']!.clip!.state).toBe('stopped'), 5000)
  expect(w.apply({ type: 'connect', from: 'clip:sequence', to: 'instrument:playVoice' })).toBe(true)
  await ready()
  // the line that was rewritten made the newest clip
  await vi.waitFor(() => expect(id('clip:sequence')).toBeGreaterThan(id('clip:sequence2')), 5000)
  // it was stopped, and stays so, past the cycle that a start would wait for
  await new Promise((r) => setTimeout(r, 2500))
  expect(made.live['clip:sequence']!.clip!.state).toBe('stopped')
  expect(made.live['clip:sequence2']!.clip!.state).toBe('playing')
  expect(made.errors).toEqual([])
}, 60_000)
