// What the traced code and the app's edits call in the frame: `__w`, which tells the frame what a
// change of the text means for what plays.
import { afterEach, beforeAll, expect, test, vi } from 'vite-plus/test'
import { ask, connect, live, reset, run } from './frame-harness.ts'

beforeAll(() => connect())
afterEach(async () => {
  await reset()
})

type Hooks = Record<string, (...args: any[]) => any>
const hooks = () => (window as unknown as { __w: Hooks }).__w
const held = () => (window as unknown as { t: Record<string, any> }).t

const SETUP = `
const ctx = new AudioContext();
const osc = new OscillatorNode(ctx);
const amp = new GainNode(ctx, { gain: 0.5 });
osc.type = 'sawtooth';
osc.connect(amp).connect(ctx.destination);
globalThis.t = { ctx, osc, amp };
`

test('an option that the declaration now has is given to the node that its old one made', async () => {
  await run(SETUP)
  const { osc, amp } = held()
  hooks().assign(amp, 'gain', 0.25)
  expect(amp.gain.value).toBe(0.25)
  hooks().assign(osc, 'type', 'square')
  expect(osc.type).toBe('square')
  // a refused value is told, and what else is there goes on
  hooks().assign(osc, 'channelCount', 0)
  expect((await live()).errors.join()).toMatch(/channelCount|NotSupported|0/i)
})

test('an option that is gone sets the param to its default, and a property back to what it was', async () => {
  await run(SETUP)
  const { osc, amp } = held()
  hooks().assign(amp, 'gain', 0.25)
  hooks().unassign(amp, 'gain')
  expect(amp.gain.value).toBe(1)
  // the line that set it is gone: it is what it was before that line
  hooks().setBack(osc, 'type')
  expect(osc.type).toBe('sine')
  // an option that was assigned is no more the first
  hooks().assign(osc, 'type', 'triangle')
  hooks().setBack(osc, 'type')
  expect(osc.type).toBe('triangle')
})

test('a param of a class of the code goes back to what the constructor left', async () => {
  await run(`
const ctx = new AudioContext();
class Boost extends GainNode {
  constructor(context) {
    super(context, { gain: 2 });
  }
}
const boost = new Boost(ctx);
boost.gain.value = 5;
globalThis.t = { boost };
`)
  const { boost } = held()
  expect(boost.gain.value).toBe(5)
  hooks().setBack(boost, 'gain')
  expect(boost.gain.value).toBe(2)
  // what has no first value, and no param, is left
  hooks().setBack(boost, 'nothing')
})

test('unmaking a node of a class ends all that the class made, also when it has a disconnect', async () => {
  await run(`
const ctx = new AudioContext();
class Voice extends GainNode {
  constructor(context) {
    super(context);
    this.osc = new OscillatorNode(context);
    this.osc.connect(this);
    this.osc.start();
  }
  disconnect() {}
}
const voice = new Voice(ctx);
globalThis.t = { voice, ctx };
`)
  const { voice } = held()
  const stop = vi.spyOn(voice.osc, 'stop')
  hooks().unmake(voice)
  expect(stop).toHaveBeenCalled()
  // twice, and for what is not made by a call, it is nothing
  hooks().unmake(voice)
  hooks().unmake(new GainNode(voice.context))
})

test('the names of the top level are kept for added code, and a slider variable follows the app', async () => {
  await run(`
let level = 1;
globalThis.t = {};
`)
  hooks().scope({ level: 1, other: 2 })
  expect(hooks().scopeNow()).toMatchObject({ level: 1, other: 2 })
  const seen: number[] = []
  hooks().variable('level', (v: number) => seen.push(v))
  hooks().variable('level', (v: number) => seen.push(v * 10))
  await ask({ type: 'variable', name: 'level', value: 4 })
  await ask({ type: 'variable', name: 'unknown', value: 4 })
  expect(seen).toEqual([4, 40])
  expect(hooks().scopeNow().level).toBe(4)
})

test('a number that was changed is what the code reads next, and the count tells those read once', async () => {
  await run(`globalThis.t = {};`)
  expect(hooks().n(7, 100)).toBe(100)
  expect(await ask({ type: 'numbers', values: [[7, 200]] })).toEqual([7])
  expect(hooks().n(7, 100)).toBe(200)
  expect(await ask({ type: 'numbers', values: [[7, 300]] })).toEqual([])
})

test('an instrument is known by its name until its declaration is gone', async () => {
  await run(`new AudioContext();`)
  const calls: unknown[][] = []
  const fn = (...args: unknown[]) => {
    calls.push(args)
    return { release: vi.fn() }
  }
  hooks().instrument('hit', 'not a function', [], true)
  hooks().instrument('hit', fn, ['time'], true)
  expect(fn[Symbol.for('wada.instrument') as never]).toEqual({ roles: ['time'], gate: true })
  const voice = await ask<number>({ type: 'play', name: 'hit', args: ['time', 60] })
  expect(voice).toBeTypeOf('number')
  expect(calls[0]![1]).toBe(60)
  expect(calls[0]![0]).toBeGreaterThan(0)
  hooks().uninstrument('hit')
  await ask({ type: 'play', name: 'hit', args: [], silent: true })
  expect(calls).toHaveLength(1)
  // an instrument that gives no voice
  hooks().instrument('quiet', () => undefined, [], false)
  expect(await ask({ type: 'play', name: 'quiet', args: [] })).toBeUndefined()
  // one that throws is an error of the code, unless it was played silently
  hooks().instrument(
    'broken',
    () => {
      throw new Error('boom')
    },
    [],
    false,
  )
  await ask({ type: 'play', name: 'broken', args: [], silent: true })
  expect((await live()).errors).toEqual([])
  await ask({ type: 'play', name: 'broken', args: [] })
  expect((await live()).errors.join()).toMatch(/boom/)
  // a voice that fails to release
  hooks().instrument(
    'stuck',
    () => ({
      release: () => {
        throw new Error('stuck')
      },
    }),
    [],
    true,
  )
  const stuck = await ask<number>({ type: 'play', name: 'stuck', args: [] })
  await ask({ type: 'release', voice: stuck })
  expect((await live()).errors.join()).toMatch(/stuck/)
})

class FakeClip {
  state: 'stopped' | 'queued' | 'playing' | 'stopping' = 'stopped'
  start = vi.fn()
  stop = vi.fn()
  forget = vi.fn()
  clock: any
  name: string
  constructor(name: string, running = true) {
    this.name = name
    this.clock = {
      running,
      cycle: 2,
      cps: 1,
      lookahead: 0.5,
      context: { currentTime: 1 },
      _forget: this.forget,
    }
  }
}

test('clips of the runtime are listed with their cycle, and started and stopped by id', async () => {
  await run(`globalThis.t = {};`)
  const clip = new FakeClip('drums')
  const idle = new FakeClip('idle', false)
  hooks().clip(clip)
  hooks().clip(idle)
  const { clips } = await live()
  expect(clips.map((c) => [c.name, c.state, c.cycle])).toEqual([
    ['drums', 'stopped', 1.5],
    ['idle', 'stopped', 0],
  ])
  await ask({ type: 'clip', id: clips[0]!.id, action: 'start' })
  expect(clip.start).toHaveBeenCalledOnce()
  clip.stop.mockImplementation(() => {
    throw new Error('no stop')
  })
  await ask({ type: 'clip', id: clips[0]!.id, action: 'stop' })
  await ask({ type: 'clip', id: 999, action: 'stop' })
  expect((await live()).errors.join()).toMatch(/no stop/)
})

const kick = () => ({ release() {} })

test('the notes of a clip are told once, with the instrument that plays them', async () => {
  await run(`globalThis.t = {};`)
  const clip = new FakeClip('drums')
  const fn = kick
  hooks().instrument('kick', fn, [], false)
  hooks().clip(clip)
  hooks().note(clip, { note: 36, time: 1.5, length: 0.25, instrument: fn })
  hooks().note(clip, { note: 38, time: 2, length: 0.5 })
  // not a clip that is known, or one with no clock
  hooks().note(new FakeClip('other'), { note: 1, time: 1, length: 1 })
  const bare = new FakeClip('bare')
  bare.clock = undefined
  hooks().clip(bare)
  hooks().note(bare, { note: 1, time: 1, length: 1 })
  const first = await live()
  expect(first.notes.map((n) => [n.note, n.length, n.instrument])).toEqual([
    [36, 250, 'kick'],
    [38, 500, undefined],
  ])
  expect(first.notes[0]!.at).toBeGreaterThan(performance.timeOrigin)
  expect((await live()).notes).toEqual([])
})

test('a clip whose line is gone is forgotten, and the one that replaces it keeps its stop', async () => {
  await run(`globalThis.t = {};`)
  const old = new FakeClip('a')
  old.state = 'stopping'
  hooks().clip(old)
  hooks().unclip(old, 'a')
  expect(old.forget).toHaveBeenCalledWith(old)
  expect((await live()).clips).toEqual([])
  const next = new FakeClip('a')
  hooks().restop('a', next)
  expect(next.stop).toHaveBeenCalledOnce()
  // one that played is not stopped when it comes again
  const playing = new FakeClip('b')
  playing.state = 'playing'
  hooks().unclip(playing, 'b')
  const again = new FakeClip('b')
  hooks().restop('b', again)
  expect(again.stop).not.toHaveBeenCalled()
})
