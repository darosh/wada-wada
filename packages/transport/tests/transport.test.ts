import { describe, expect, it } from 'vite-plus/test'
import { createTransport, type TransportState } from '../src/index.ts'

/** A context whose time is told, and a timer that is called by hand. */
function fake() {
  const context = { currentTime: 10 }
  let tick: (() => void) | undefined
  const timer = (fn: () => void) => {
    tick = fn
    return () => (tick = undefined)
  }
  const advance = (to: number) => {
    context.currentTime = to
    tick?.()
  }
  return { context, timer, advance, running: () => !!tick }
}

describe('position', () => {
  it('is held while stopped, and goes at the tempo while playing', () => {
    const { context, timer } = fake()
    const t = createTransport(context, { bpm: 120, timer })
    expect(t.beatAt(12)).toBe(0)
    t.play()
    expect(t.beatAt(12)).toBeCloseTo(4)
    expect(t.timeAt(8)).toBeCloseTo(14)
    context.currentTime = 11
    t.stop()
    expect(t.beatAt(20)).toBeCloseTo(2)
    t.play()
    // it goes on from the 2 beats that it stopped at
    expect(t.beatAt(12)).toBeCloseTo(4)
  })

  it('goes on from where it is when the tempo changes: it does not jump', () => {
    const { context, timer } = fake()
    const t = createTransport(context, { bpm: 60, timer })
    t.play()
    context.currentTime = 14
    expect(t.beatAt(14)).toBeCloseTo(4)
    t.bpm = 120
    expect(t.beatAt(14)).toBeCloseTo(4)
    expect(t.beatAt(15)).toBeCloseTo(6)
  })

  it('counts bars, beats and ticks from 1, as the signature says', () => {
    const { context, timer } = fake()
    const t = createTransport(context, { bpm: 60, signature: [3, 4], timer })
    t.play({ from: 3 + 1.5 })
    expect(t.positionAt(10)).toEqual({ beat: 4.5, bar: 2, beatInBar: 2, tick: 480 })
    // 6/8: six eighths, which are 3 quarters a bar
    t.signature = { beatsPerBar: 6, beatUnit: 8 }
    expect(t.barBeats).toBe(3)
    expect(t.positionAt(10).bar).toBe(2)
  })

  it('refuses what is not a tempo, a signature or a loop', () => {
    const { context } = fake()
    expect(() => createTransport(context, { bpm: 0 })).toThrow(RangeError)
    expect(() => createTransport(context, { signature: [4, 3] })).toThrow(RangeError)
    expect(() => createTransport(context, { loop: { from: 4, to: 4 } })).toThrow(RangeError)
  })
})

describe('what follows it', () => {
  it('is told the state when it subscribes and at each change, and not after it ends it', () => {
    const { context, timer } = fake()
    const t = createTransport(context, { timer })
    const told: TransportState[] = []
    const end = t.subscribe((s) => told.push(s))
    t.play()
    t.bpm = 90
    t.stop()
    end()
    t.play()
    expect(told.map((s) => [s.playing, s.bpm])).toEqual([
      [false, 120],
      [true, 120],
      [true, 90],
      [false, 90],
    ])
  })

  it('tells a beat and a bar ahead of their time', () => {
    const { context, timer, advance } = fake()
    const t = createTransport(context, { bpm: 120, timer, lookahead: 0.1 })
    const bars: number[] = []
    const beats: number[] = []
    t.on('bar', (e) => bars.push(e.time))
    t.on('beat', (e) => beats.push(e.time))
    t.play()
    advance(10.05)
    advance(10.55)
    advance(12.1)
    // beat 0 at 10, then every half second as far as a tenth of a second past the last look; a bar every 2 s
    expect(beats.map((b) => Math.round(b * 100) / 100)).toEqual([10, 10.5, 11, 11.5, 12])
    expect(bars.map((b) => Math.round(b * 100) / 100)).toEqual([10, 12])
  })

  it('wraps at the end of a loop and tells of the jump', () => {
    const { context, timer, advance } = fake()
    const t = createTransport(context, { bpm: 60, loop: { from: 0, to: 4 }, timer })
    const jumps: number[] = []
    t.on('seek', (e) => jumps.push(e.beat))
    t.play()
    advance(14.01)
    expect(jumps).toEqual([0])
    expect(t.beatAt(15)).toBeCloseTo(0.99, 1)
  })
})

describe('start with another', () => {
  it('waits for the bar of the other, and starts at it', () => {
    const { context, timer, advance } = fake()
    const a = createTransport(context, { bpm: 120, timer })
    const b = createTransport(context, { bpm: 90, timer })
    a.play()
    context.currentTime = 10.7
    b.startWith(a, { quantize: 'bar' })
    expect(b.playing).toBe(false)
    // the bar of `a` is at 12
    advance(11.8)
    expect(b.playing).toBe(false)
    advance(11.95)
    expect(b.playing).toBe(true)
    expect(b.state().time).toBeCloseTo(12)
    expect(b.beatAt(12)).toBe(0)
    expect(b.beatAt(12.5)).toBeCloseTo(0.75)
  })

  it('starts at once when the other is not rolling, and a stop calls off a start that waits', () => {
    const { context, timer } = fake()
    const a = createTransport(context, { timer })
    const b = createTransport(context, { timer })
    b.startWith(a)
    expect(b.playing).toBe(true)
    b.stop()
    a.play()
    b.startWith(a)
    b.stop()
    context.currentTime = 20
    expect(b.playing).toBe(false)
  })
})

describe('the timer', () => {
  it('runs only while something is rolling or waited for', () => {
    const { context, timer, running } = fake()
    const t = createTransport(context, { timer })
    expect(running()).toBe(false)
    t.play()
    expect(running()).toBe(true)
    t.stop()
    expect(running()).toBe(false)
    t.dispose()
  })
})

describe('starting', () => {
  it('is true while a start that is waited for is on its way, and not when it plays or is stopped', () => {
    const { context, timer, advance } = fake()
    const t = createTransport(context, { bpm: 120, timer })
    expect(t.starting).toBe(false)
    t.play({ at: 12 })
    expect(t.starting).toBe(true)
    expect(t.playing).toBe(false)
    advance(11.95)
    advance(12)
    expect(t.playing).toBe(true)
    expect(t.starting).toBe(false)
    t.stop()
    t.play({ at: 20 })
    expect(t.starting).toBe(true)
    t.stop()
    expect(t.starting).toBe(false)
  })

  it('is true while it waits for the bar of another', () => {
    const { context, timer } = fake()
    const a = createTransport(context, { bpm: 120, timer })
    const b = createTransport(context, { bpm: 120, timer })
    a.play()
    context.currentTime = 10.5
    b.startWith(a, { quantize: 'bar' })
    expect(b.starting).toBe(true)
  })
})
