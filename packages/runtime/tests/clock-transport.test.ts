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

/** A transport with a loop and a pattern, ticked by hand: what is played, with the time that the context had when it was made. */
function looped(loop: { from: number; to: number } | null, pattern = 'kick snare') {
  const ctx = { currentTime: 10 }
  const ticks: (() => void)[] = []
  const timer = (fn: () => void) => {
    ticks.push(fn)
    return () => void ticks.splice(ticks.indexOf(fn), 1)
  }
  const transport = createTransport(ctx, { bpm: 120, loop, timer })
  const made: { name: string; time: number; now: number }[] = []
  const names = ['kick', 'snare', 'hat']
  const clip = play(
    pattern,
    Object.fromEntries(
      names.map((name) => [
        name,
        ((time: number) => void made.push({ name, time, now: ctx.currentTime })) as Instrument,
      ]),
    ),
    { transport },
  )
  const run = (until: number) => {
    for (; ctx.currentTime < until; ctx.currentTime += 0.025) for (const t of Array.from(ticks)) t()
  }
  return { ctx, transport, made, clip, run }
}

test('a loop: each lap plays its first note once, on time, and what is made for it is made before the lap', () => {
  // two bars of 2 seconds, in a loop: 4 seconds a lap
  const { transport, made, run } = looped({ from: 0, to: 8 })
  transport.play()
  run(22)
  const kicks = made.filter((m) => m.name === 'kick' && m.time < 22)
  expect(kicks.map((m) => Number(m.time.toFixed(3)))).toEqual([10, 12, 14, 16, 18, 20])
  // none of them was made after its time: the first of a lap is not late
  expect(kicks.filter((m) => m.now > m.time + 1e-9)).toEqual([])
  const snares = made.filter((m) => m.name === 'snare' && m.time < 22)
  expect(snares.map((m) => Number(m.time.toFixed(3)))).toEqual([11, 13, 15, 17, 19, 21])
})

test('a loop of a pattern of two cycles goes round from its start: the second cycle is not played twice', () => {
  const { transport, made, run } = looped({ from: 0, to: 8 }, '<kick snare> hat')
  transport.play()
  run(22)
  // a bar is a cycle: the first has a kick on its first half, the second a snare, and a lap is two bars
  const first = made.filter((m) => m.name !== 'hat' && m.time < 22)
  expect(first.map((m) => [m.name, Number(m.time.toFixed(2))])).toEqual([
    ['kick', 10],
    ['snare', 12],
    ['kick', 14],
    ['snare', 16],
    ['kick', 18],
    ['snare', 20],
  ])
})

test('a loop that is not a number of bars is waited for, and the lap is not made twice either', () => {
  // 6 beats is a bar and a half
  const { transport, made, run } = looped({ from: 0, to: 6 })
  transport.play()
  run(20)
  const times = made.filter((m) => m.name === 'kick' && m.time < 20).map((m) => m.time)
  expect(new Set(times.map((t) => t.toFixed(2))).size).toBe(times.length)
  expect(times.length).toBeGreaterThan(3)
})

test('a seek that is asked for is a jump, and a lap is not: the clip goes on from where the transport is', () => {
  const { transport, made, run, ctx } = looped({ from: 0, to: 8 })
  transport.play()
  run(11)
  transport.seek(4)
  run(14)
  // after the jump to beat 4, bar 2 starts a second later: the snare of it, at its half
  const after = made.filter((m) => m.now >= 11 && m.time > 11)
  expect(after.length).toBeGreaterThan(0)
  expect(ctx.currentTime).toBeGreaterThan(14)
})

test('a loop: a clip that is stopped stops, and started again plays every lap in full, whichever bar of the loop it was at', () => {
  const ctx = { currentTime: 10 }
  const ticks: (() => void)[] = []
  const timer = (fn: () => void) => {
    ticks.push(fn)
    return () => void ticks.splice(ticks.indexOf(fn), 1)
  }
  // two bars of 2 seconds, in a loop: 4 seconds a lap
  const transport = createTransport(ctx, { bpm: 120, loop: { from: 0, to: 8 }, timer })
  const log: [string, number][] = []
  const c = play('kick snare', voices(log, ['kick', 'snare']), { transport })
  const run = (until: number) => {
    for (; ctx.currentTime < until - 1e-9; ctx.currentTime += 0.025)
      for (const t of Array.from(ticks)) t()
  }
  transport.play()
  run(13.5) // in the second bar of the lap
  c.stop() // the end of that bar is the end of the loop
  run(15)
  expect(c.state).toBe('stopped')
  const before = log.length
  run(20)
  expect(log.length).toBe(before)
  // started in the first bar of a lap (t = 20.5): waits for the second, then plays all laps in full
  run(20.5)
  c.start()
  log.length = 0
  run(31)
  const kicks = log.filter(([n]) => n === 'kick').map(([, t]) => Number(t.toFixed(2)))
  expect(kicks).toEqual([22, 24, 26, 28, 30])
  expect(log.filter(([n]) => n === 'snare').length).toBe(5)
})
