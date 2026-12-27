import { expect, test } from 'vite-plus/test'
import { createTransport } from '@wada-wada/transport'
import { play, type Instrument } from '../src/index.ts'

/** A context whose time is moved by hand, and a transport and clock that are ticked by hand. */
function setup(bpm = 120) {
  const ctx = { currentTime: 10 }
  const ticks: (() => void)[] = []
  const timer = (fn: () => void) => {
    ticks.push(fn)
    return () => void ticks.splice(ticks.indexOf(fn), 1)
  }
  const transport = createTransport(ctx, { bpm, timer })
  const advance = (until: number) => {
    for (; ctx.currentTime < until - 1e-9; ctx.currentTime += 0.025)
      for (const t of Array.from(ticks)) t()
    ctx.currentTime = until
    for (const t of Array.from(ticks)) t()
  }
  return { ctx, transport, advance }
}
const voices = (log: [string, number][], names: string[]) =>
  Object.fromEntries(
    names.map((name) => [name, ((time: number) => void log.push([name, time])) as Instrument]),
  )
const round = (log: [string, number][]) => log.map(([n, t]) => [n, Number(t.toFixed(3))])

test('a pattern on a transport plays in its bars, only while it plays, and a start of the clip does not start it', () => {
  const { transport, advance } = setup(120)
  const log: [string, number][] = []
  // a bar of 4/4 at 120 BPM is two seconds, which is a cycle
  const c = play('kick snare', voices(log, ['kick', 'snare']), { transport })
  advance(12)
  expect(log).toEqual([])
  expect(c.state).toBe('queued')
  transport.play()
  advance(14.2)
  expect(round(log)).toEqual([
    ['kick', 12],
    ['snare', 13],
    ['kick', 14],
  ])
  transport.stop()
  const count = log.length
  advance(20)
  expect(log.length).toBe(count)
})

test('a tempo that changes is followed from where the beat is, and cps is the tempo of the transport', () => {
  const { transport, advance } = setup(120)
  const log: [string, number][] = []
  const c = play('a b', voices(log, ['a', 'b']), { transport })
  expect(c.clock.cps).toBeCloseTo(0.5)
  transport.play()
  advance(10.5)
  c.clock.cps = 1
  expect(transport.bpm).toBeCloseTo(240)
  advance(13)
  // `a` at 10; at 10.5 the beat is 1, and a beat is then a quarter of a second: `b` (beat 2) at 10.75, a cycle of a second on
  expect(round(log)).toEqual([
    ['a', 10],
    ['b', 10.75],
    ['a', 11.25],
    ['b', 11.75],
    ['a', 12.25],
    ['b', 12.75],
  ])
})

test('two transports are two clocks: what is on one is not moved by the other', () => {
  const { ctx, transport: slow, advance } = setup(60)
  const fast = createTransport(ctx, { bpm: 240, timer: () => () => {} })
  const log: [string, number][] = []
  play('s', voices(log, ['s']), { transport: slow })
  play('f', voices(log, ['f']), { transport: fast })
  slow.play()
  advance(18.5)
  // a bar of the slow one is four seconds: a cycle at 10, 14 and 18, and the fast one, not started, plays nothing
  expect(round(log)).toEqual([
    ['s', 10],
    ['s', 14],
    ['s', 18],
  ])
})

test('a loop: each lap plays its first note once, at the moment of the lap, and nothing is made twice', () => {
  const ctx = { currentTime: 10 }
  const ticks: (() => void)[] = []
  const timer = (fn: () => void) => {
    ticks.push(fn)
    return () => void ticks.splice(ticks.indexOf(fn), 1)
  }
  // two bars of 2 seconds, in a loop: 4 seconds a lap
  const transport = createTransport(ctx, { bpm: 120, loop: { from: 0, to: 8 }, timer })
  const log: [string, number][] = []
  play('kick snare', voices(log, ['kick', 'snare']), { transport })
  transport.play()
  for (; ctx.currentTime < 22; ctx.currentTime += 0.025) for (const t of Array.from(ticks)) t()
  // a kick on every bar, one at the start of the lap among them; a snare in the middle of each bar
  const kicks = log.filter(([n, t]) => n === 'kick' && t < 22).map(([, t]) => Number(t.toFixed(2)))
  expect(kicks).toEqual([10, 12, 14, 16, 18, 20])
  const snares = log
    .filter(([n, t]) => n === 'snare' && t < 22)
    .map(([, t]) => Number(t.toFixed(2)))
  expect(snares).toEqual([11, 13, 15, 17, 19, 21])
})
