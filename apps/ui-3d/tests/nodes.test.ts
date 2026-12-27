// Nodes that need no Web Audio to be tested.
import { expect, test, vi } from 'vite-plus/test'
import { gain, scaleOf } from '../src/nodes/gain.ts'
import { baseWave, cyclesOf, oscillator } from '../src/nodes/oscillator.ts'
import { clip } from '../src/nodes/clip.ts'
import { transport } from '../src/nodes/transport.ts'
import { compressor, outputOf } from '../src/nodes/compressor.ts'
import { constant } from '../src/nodes/constant.ts'
import { pan } from '../src/nodes/pan.ts'
import { panner } from '../src/nodes/panner.ts'
import { delay, delayScale } from '../src/nodes/delay.ts'
import { shaper } from '../src/nodes/shaper.ts'
import { worklet } from '../src/nodes/worklet.ts'
import { keyAt } from '../src/nodes/keyboard.ts'
import { themeOf } from '../src/theme.ts'

const look = {
  theme: themeOf('neon'),
  palette: themeOf('neon').palette('GainNode'),
  off: new Set<string>(),
  chosen: false,
  time: 0,
}
const up = (value: number, y: number) =>
  gain.drag('gain', { gain: value }, { x: 0, y }, new Set()).gain
const counts = (value: number) =>
  gain.shapes({ gain: value }, look).map((shape) => [shape.key, shape.positions.length])

test('the scale of a gain fits its value', () => {
  expect([0.01, 1, 3, 500].map(scaleOf)).toEqual([2, 2, 5, 1000])
  expect(scaleOf(-3)).toBe(5)
})

test('a drag up on a gain raises it, and never takes it through zero', () => {
  expect(up(1, 100)).toBe(2)
  expect(up(1, -1000)).toBe(0)
  expect(up(-1, 50)).toBe(-0.5)
  expect(up(0, 50)).toBe(0.5)
  expect(gain.drag('gain', { gain: 1 }, { x: 0, y: 100 }, new Set(['gain']))).toEqual({ gain: 1 })
})

test('whatever a gain is, its picture has the same vertices', () => {
  for (const value of [0, -2, 0.01, 500]) {
    expect(counts(value)).toEqual(counts(1))
    expect(
      gain.shapes({ gain: value }, look).every((s) => s.positions.every(Number.isFinite)),
    ).toBe(true)
  }
  expect(gain.anchors({ gain: 0.5 })[0]!.text).toBe('gain 0.5')
})

test('a wave has more cycles the higher it is', () => {
  expect([0, 20, 20_000, -20].map(cyclesOf)).toEqual([1, 1, 5, 1])
})

const WAVES = ['sine', 'square', 'sawtooth', 'triangle', 'custom'] as const

test('a wave is made with one cycle more than is shown, with its jumps exactly on points', () => {
  for (const type of WAVES)
    for (const cycles of [1, 2.79, 5]) {
      const points = baseWave(type, cycles)
      expect(points.flat().every(Number.isFinite)).toBe(true)
      expect(points[0]![0]).toBe(-1)
      expect(points.at(-1)![0]).toBeCloseTo(1 + 2 / cycles, 12)
      expect(points.every(([, y]) => Math.abs(y) <= 1)).toBe(true)
    }
  const square = baseWave('square', 2)
  const jumps = square.filter(([x, y], i) => y === 1 && square[i + 1]?.[0] === x)
  expect(jumps.length).toBeGreaterThan(0)
  expect(Math.max(...baseWave('triangle', 2).map(([, y]) => y))).toBe(1)
})

/** What each wave is at a place of its cycle, and where in a cycle it jumps. */
const frac = (x: number) => x - Math.floor(x)
const analytic = {
  sine: { at: (u: number) => Math.sin(2 * Math.PI * u), jumps: [] as number[] },
  square: { at: (u: number) => (frac(u) < 0.5 ? 1 : -1), jumps: [0, 0.5] },
  sawtooth: { at: (u: number) => 2 * frac(u + 0.5) - 1, jumps: [0.5] },
  triangle: { at: (u: number) => 1 - 4 * Math.abs(frac(u + 0.25) - 0.5), jumps: [] as number[] },
  custom: { at: (u: number) => Math.sin(2 * Math.PI * u), jumps: [] as number[] },
}

/** The height of a line of points at a place across. */
const heightAt = (points: readonly (readonly [number, number])[], x: number) => {
  const i = points.findIndex(([px], at) => px >= x && at > 0)
  const [[ax, ay], [bx, by]] = [points[i - 1]!, points[i]!]
  return bx === ax ? ay : ay + ((by - ay) * (x - ax)) / (bx - ax)
}

test('a wave that is shifted by a phase and cut at the edges is the wave at that phase', () => {
  for (const type of WAVES)
    for (const cycles of [1.5, 2.79, 4.6])
      for (const phase of [0, 0.13, 0.5, 0.91]) {
        const base = baseWave(type, cycles)
        const shift = (2 * phase) / cycles
        for (let k = 1; k < 80; k++) {
          const x = -1 + (2 * k) / 80
          // the cycle that the place is in, as it has drifted
          const u = phase + (cycles * (x + 1)) / 2
          const { at, jumps } = analytic[type]
          // not at a jump, where it is up to which side is meant
          if (jumps.some((j) => Math.abs(frac(u) - j) < 0.03 || Math.abs(frac(u) - j) > 0.97))
            continue
          expect(heightAt(base, x + shift), `${type} ${cycles} ${phase} ${x}`).toBeCloseTo(at(u), 1)
        }
      }
})

test('a drag changes the frequency of an oscillator from where it is', () => {
  const lfo = { type: 'sine' as const, frequency: 0.5, detune: 0 }
  const by = (frequency: number, x: number) =>
    oscillator.drag('picture', { ...lfo, frequency }, { x, y: 0 }, new Set()).frequency
  expect(by(0.5, 60)).toBe(1)
  expect(by(-100, 60)).toBe(-200)
  expect(by(0, 60)).toBe(2)
  expect(oscillator.unused!({ ...lfo, type: 'custom' })).toEqual(['type'])
  expect(oscillator.anchors({ ...lfo, frequency: 0.08 })[0]!.text).toBe('0.08 Hz')
})

test('the key at a place of a keyboard', () => {
  const reach = 3.06
  const space = 2 * (reach - 0.56)
  // C to C: eight white keys that fill the keyboard
  const width = Math.min((0.8 * space) / 7, space / 8)
  const left = -(8 * width) / 2
  const at = (keys: number, y: number) => keyAt({ x: left + keys * width, y }, reach)
  expect(at(0.2, 0.4)).toBe(60)
  expect(at(7.8, 0.4)).toBe(72)
  // a black key is over the white ones, in its upper part
  expect(at(1, -0.4)).toBe(61)
  expect(at(1, 0.4)).toBe(62)
  // between E and F there is none
  expect(at(2.9, -0.4)).toBe(64)
  expect(keyAt({ x: -reach + 0.2, y: 0 }, reach)).toBeUndefined()
  expect(at(3.5, 0.8)).toBeUndefined()
})

test('a keyboard starts where its pitch is and reaches as many octaves as its range', () => {
  const reach = 3.06
  const keysOfFirst = (pitch: number) => {
    for (let x = -reach; x < reach; x += 0.005)
      if (keyAt({ x, y: -0.4 }, reach, { pitch, range: 12 }) === pitch) return x
    return Number.NaN
  }
  const from = (pitch: number, range: number) => {
    const notes = new Set<number>()
    for (let x = -reach; x < reach; x += 0.01)
      for (const y of [-0.4, 0.4]) {
        const note = keyAt({ x, y }, reach, { pitch, range })
        if (note !== undefined) notes.add(note)
      }
    return [Math.min(...notes), Math.max(...notes), notes.size]
  }
  expect(from(60, 12)).toEqual([60, 72, 13])
  expect(from(48, 24)).toEqual([48, 72, 25])
  expect(from(62, 12)).toEqual([62, 74, 13])
  expect(from(60, 5)).toEqual([60, 65, 6])
  // a black key at the start is over the line between white ones, inside the keyboard
  const black = keysOfFirst(61)
  expect(black).toBeGreaterThanOrEqual(-reach + 0.56)
})

test('a keyboard sets its pitch and its range by semitones, within MIDI', async () => {
  const { keyboard } = await import('../src/nodes/keyboard.ts')
  const keys = { pitch: 60, range: 12 }
  expect(keyboard.step('pitch', keys, 80)).toEqual({ pitch: 70, range: 12 })
  expect(keyboard.step('range', keys, 24)).toEqual({ pitch: 60, range: 15 })
  expect(keyboard.step('range', keys, -999).range).toBe(1)
  expect(keyboard.step('range', keys, 9999).range).toBe(48)
  // the top key is still a note
  expect(keyboard.step('pitch', keys, 9999).pitch).toBe(115)
  expect(keyboard.step('pitch', keys, -9999).pitch).toBe(0)
  expect(keyboard.step('range', { pitch: 120, range: 6 }, 999)).toEqual({ pitch: 79, range: 48 })
  expect(keyboard.anchors(keys).map((a) => a.text)).toEqual(['pitch C4', 'range 12', 'thru on'])
  expect(keyboard.anchors({ ...keys, thru: false }).at(-1)?.text).toBe('thru off')
  // a name that is no value of the keys leaves them as they are
  expect(keyboard.step('thru', keys, 80)).toBe(keys)
  expect(keyboard.click?.('thru', keys, new Set())).toEqual({ ...keys, thru: false })
  expect(keyboard.click?.('thru', { ...keys, thru: false }, new Set())).toEqual({
    ...keys,
    thru: true,
  })
})

test('however far it is dragged, the frequency of an oscillator stays one it can have', () => {
  const from = { type: 'sine' as const, frequency: 440, detune: 0 }
  expect(oscillator.step('frequency', from, 2000).frequency).toBe(20_000)
  expect(oscillator.step('frequency', { ...from, frequency: -440 }, 2000).frequency).toBe(-20_000)
})

const delayUp = (delayTime: number, y: number) =>
  delay.drag('delayTime', { delayTime }, { x: 0, y }, new Set()).delayTime
const delayParts = (delayTime: number) =>
  delay.shapes({ delayTime }, look).map((shape) => [shape.key, shape.positions.length])
const clipLook = (state: 'off' | 'stopped' | 'queued' | 'playing' | 'stopping', extra = {}) =>
  clip.shapes({ state, ...extra }, look)

test('a delay is dragged up for more, on a scale that fits it', () => {
  expect([0.2, 1, 3].map(delayScale)).toEqual([1, 2, 5])
  expect(delayUp(0.5, 100)).toBe(1)
  expect(delayUp(0.5, -1000)).toBe(0)
  // empty, half and full: the same parts
  expect(delayParts(0)).toEqual(delayParts(0.5))
  expect(delayParts(2)).toEqual(delayParts(0.5))
})

const button = (state: 'off' | 'stopped' | 'queued' | 'playing' | 'stopping', extra = {}) =>
  clipLook(state, extra).find((s) => s.key === 'button')!
const keys = (state: 'off' | 'stopped' | 'playing', autostart?: boolean) =>
  clipLook(state, { autostart }).map((s) => s.key)
const stateRead = (state: string, now: number) => {
  vi.spyOn(performance, 'now').mockReturnValue(now)
  const read = clip.read({ clip: { id: 1, state, cycle: 0 } } as never, { autostart: false })
  vi.restoreAllMocks()
  return read
}

test('a clip is a static square when stopped and a static arrow when it plays', () => {
  expect(button('off').color).toBe(look.palette.offText)
  expect(button('stopped').color).toBe(look.palette.text)
  expect(button('stopped').positions.length).toBe(12)
  expect(button('playing').positions.length).toBe(9)
  expect(button('off').positions.length).toBe(9)
  // on its way to play it is the arrow, on its way to stop it is the square
  expect(button('queued').positions.length).toBe(9)
  expect(button('stopping').positions.length).toBe(12)
})

test('a clip blinks only while a start or a stop is waited for', () => {
  for (const now of [0, 350, 700, 1050]) {
    expect(stateRead('playing', now)!.lit).toBe(true)
    expect(stateRead('stopped', now)!.lit).toBe(true)
  }
  for (const state of ['queued', 'stopping']) {
    expect(stateRead(state, 0)!.lit).toBe(true)
    expect(stateRead(state, 350)!.lit).toBe(false)
    expect(stateRead(state, 700)!.lit).toBe(true)
  }
  expect(button('queued', { lit: false }).color).toBe(look.palette.offText)
  expect(button('playing', { lit: true }).color).toBe(look.palette.text)
})

/** What of the picture is the button and its line, and not the beats below. */
const upper = (state: 'off' | 'stopped' | 'playing', autostart?: boolean) =>
  keys(state, autostart).filter((key) => !key.startsWith('type '))

test('a clip that starts by itself has a line before its triangle', () => {
  expect(upper('playing')).toEqual(['button', 'bar'])
  expect(upper('off', true)).toEqual(['button', 'bar'])
  expect(upper('playing', false)).toEqual(['button'])
  // the stop sign is only that
  expect(upper('stopped', true)).toEqual(['button'])
})

const marks = (state: 'off' | 'stopped' | 'playing', beat?: number) =>
  clipLook(state, { beat }).filter((s) => s.key.startsWith('type '))

test('a clip has a mark for each beat of its cycle, and the beat that it is at stands out while it plays', () => {
  expect(marks('playing', 2)).toHaveLength(4)
  const colors = (beat?: number, state: 'off' | 'stopped' | 'playing' = 'playing') =>
    marks(state, beat).map((m) => m.color)
  // one of them is not like the others, while it plays; none while it does not
  expect(new Set(colors(2)).size).toBe(2)
  expect(colors(2)[1]).not.toBe(colors(2)[0])
  expect(new Set(colors(2, 'stopped')).size).toBe(1)
})

const clipAt = (cycle: number) =>
  clip.read({ clip: { id: 1, state: 'playing', cycle } } as never, undefined) as {
    bar: number
    beat: number
  }

test('a clip says where its clock is, as the bar of its cycle and the beat in it', () => {
  expect(clipAt(0)).toMatchObject({ bar: 1, beat: 1 })
  expect(clipAt(1.3)).toMatchObject({ bar: 2, beat: 2 })
  expect(clipAt(2.99)).toMatchObject({ bar: 3, beat: 4 })
  const [, position] = clip.anchors({ state: 'playing', bar: 2, beat: 3 })
  expect(position).toMatchObject({ param: 'position', text: 'bar 2:3' })
  expect(clip.anchors({ state: 'stopped', bar: 2, beat: 3 })[1]!.text).toBe('bar')
})

test('the button of a clip and of a transport is a control of its face, with a cursor to click', () => {
  for (const kind of [clip, transport]) {
    expect(kind.zoneAt({ x: 0.1, y: 0 }, false)).toBe('button')
    // a cursor of a control, and not the one of what is moved
    expect(['select', 'turn']).toContain(kind.cursor('button', new Set()))
    // dragging from it changes nothing
    expect(kind.drag('button', {}, { x: 30, y: 0 }, new Set())).toEqual({})
  }
})

test('a click on the autoplay of a clip turns it', () => {
  expect(clip.click!('autostart', {}, new Set())).toEqual({ autostart: false })
  expect(clip.click!('autostart', { autostart: false }, new Set())).toEqual({ autostart: true })
})

test('a wave shaper without a curve shows a straight one, and names its oversampling', () => {
  const [, , line] = shaper.shapes({ oversample: 'none' }, look)
  expect(line?.key).toBe('curve')
  expect(shaper.anchors({ oversample: '4x' })[0]?.text).toBe('oversample 4x')
})

const across = (from: number, x: number) =>
  pan.drag('pan', { pan: from }, { x, y: 0 }, new Set()).pan

test('a pan moves across, and stays between the sides', () => {
  expect(across(0, 60)).toBe(0.5)
  expect(across(0.9, 100)).toBe(1)
  expect(across(-0.9, -100)).toBe(-1)
  expect(pan.drag('pan', { pan: 0 }, { x: 60, y: 0 }, new Set(['pan']))).toEqual({ pan: 0 })
  for (const value of [-1, 0, 1, 7]) {
    const shapes = pan.shapes({ pan: value }, look)
    expect(shapes.map((s) => s.positions.length)).toEqual(
      pan.shapes({ pan: 0 }, look).map((s) => s.positions.length),
    )
    expect(shapes.every((s) => s.positions.every(Number.isFinite))).toBe(true)
  }
})

const raise = (from: number, y: number) =>
  constant.drag('offset', { offset: from }, { x: 0, y }, new Set()).offset

test('a constant goes up and down, through zero', () => {
  expect(raise(1, 100)).toBe(3)
  expect(raise(0, -50)).toBe(-1)
  expect(constant.anchors({ offset: -3 })[0]!.text).toBe('offset -3')
  for (const value of [-500, 0, 1, 1e6]) {
    expect(
      constant.shapes({ offset: value }, look).every((s) => s.positions.every(Number.isFinite)),
    ).toBe(true)
  }
})

const squeeze = { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 }

test('a compressor passes what is below the threshold, and squeezes what is above', () => {
  expect(outputOf(squeeze, -80)).toBe(-80)
  expect(outputOf(squeeze, 0)).toBeCloseTo(-24 + 24 / 12)
  // the knee joins them without a step
  expect(outputOf(squeeze, -39 - 1e-9)).toBeCloseTo(outputOf(squeeze, -39 + 1e-9))
  expect(outputOf(squeeze, -9 - 1e-9)).toBeCloseTo(outputOf(squeeze, -9 + 1e-9))
  // no knee is no division by zero
  expect(outputOf({ ...squeeze, knee: 0 }, -24)).toBe(-24)
})

const at = (knee: number, pixels: number) => compressor.step('knee', { ...squeeze, knee }, pixels)

test('a compressor knee is moved in dB, on its arc, from 0 to 40', () => {
  // a knee above 1 stays above it, and a drag across 240 pixels is the whole 40 dB
  expect(at(12, 0).knee).toBe(12)
  expect(at(12, 6).knee).toBe(13)
  expect(at(0, 1e6).knee).toBe(40)
  expect(at(12, -1e6).knee).toBe(0)
  expect(compressor.zoneAt({ x: 0, y: -1.1 }, true)).toBeUndefined()
  expect(compressor.zoneAt({ x: 0, y: 0 }, false)).toBe('picture')
  expect(compressor.params).toContain('knee')
})

test('a compressor drags the threshold up and down, the ratio across, the times on their arcs', () => {
  const by = (zone: string, x: number, y: number) =>
    compressor.drag(zone, squeeze, { x, y }, new Set())
  expect(by('picture', 0, 24.0).threshold).toBe(-14)
  expect(by('picture', 0, 1e6).threshold).toBe(0)
  expect(by('picture', 240, 0).ratio).toBe(20)
  expect(by('picture', -1e6, 0).ratio).toBe(1)
  expect(by('attack', 80, 0).attack).toBeGreaterThan(0.003)
  expect(by('release', -80, 0).release).toBeLessThan(0.25)
  expect(
    compressor.drag('picture', squeeze, { x: 50, y: 50 }, new Set(['threshold', 'ratio'])),
  ).toEqual(squeeze)
  const counts = (v: typeof squeeze) => compressor.shapes(v, look).map((s) => s.positions.length)
  for (const v of [
    { ...squeeze, threshold: 0, knee: 0, ratio: 1 },
    { ...squeeze, threshold: -100, knee: 40, ratio: 20, attack: 0, release: 1 },
  ]) {
    expect(counts(v)).toEqual(counts(squeeze))
    expect(compressor.shapes(v, look).every((s) => s.positions.every(Number.isFinite))).toBe(true)
  }
  expect(
    compressor
      .anchors(squeeze)
      .map((a) => a.param)
      .toSorted(),
  ).toEqual(['attack', 'knee', 'ratio', 'release', 'threshold'])
})

test('a pad has the note it is set to, and a drag changes it by whole notes', async () => {
  const { pad, noteName, onPad } = await import('../src/nodes/pad.ts')
  expect(noteName(60)).toBe('C4')
  expect(noteName(36)).toBe('C2')
  expect(noteName(70)).toBe('A#4')
  const none = new Set<string>()
  expect(pad.drag('pitch', { pitch: 60 }, { x: 0, y: 80 }, none)).toEqual({ pitch: 70 })
  // never past the ends of MIDI
  expect(pad.drag('pitch', { pitch: 60 }, { x: 0, y: 9999 }, none)).toEqual({ pitch: 127 })
  expect(pad.drag('pitch', { pitch: 60 }, { x: 0, y: -9999 }, none)).toEqual({ pitch: 0 })
  expect(pad.drag('pitch', { pitch: 60 }, { x: 0, y: 80 }, new Set(['pitch']))).toEqual({
    pitch: 60,
  })
  // the square, and not the corners of the disc
  expect(onPad({ x: 0, y: 0 })).toBe(true)
  expect(onPad({ x: 0.9, y: 0.9 })).toBe(false)
  expect(pad.shapes({ pitch: 60 }, look).length).toBeGreaterThan(0)
})

test('a worklet takes the parameters that its processor has, by name', () => {
  const live = { params: { wet: { value: 0.5, default: 0.3 }, dry: { value: 1, default: 1 } } }
  const values = worklet.read(live as any)!
  expect(Object.entries(values)).toEqual([
    ['wet', 0.5],
    ['dry', 1],
  ])
  expect(worklet.anchors(values).map((a) => a.param)).toEqual(['wet', 'dry'])
  expect(worklet.step('wet', values, 100)).toMatchObject({ wet: 1.5, dry: 1 })
  const capped = worklet.read({
    params: { wet: { value: 0.5, default: 0.3, min: 0, max: 1 } },
  } as any)!
  expect(worklet.step('wet', capped, 50)).toMatchObject({ wet: 0.75 })
  expect(worklet.step('wet', capped, 1000).wet).toBe(1)
  expect(worklet.step('wet', capped, -1000).wet).toBe(0)
  expect(worklet.step('nope', values, 100)).toBe(values)
})

const spot = {
  positionX: 0,
  positionY: 0,
  positionZ: 0,
  refDistance: 1,
  rolloffFactor: 1,
}

test('a spatial panner moves on the map: up is in front, and the map has an edge', () => {
  const none = new Set<string>()
  // 120 px is half of the 240 across, which is 20 units
  expect(panner.drag('picture', spot, { x: 12, y: 12 }, none)).toMatchObject({
    positionX: 1,
    positionZ: -1,
  })
  expect(panner.drag('picture', spot, { x: 1e4, y: -1e4 }, none)).toMatchObject({
    positionX: 10,
    positionZ: 10,
  })
  expect(panner.drag('picture', spot, { x: 12, y: 12 }, new Set(['positionX']))).toMatchObject({
    positionX: 0,
    positionZ: -1,
  })
  expect(panner.step('positionX', spot, 12).positionX).toBe(1)
  expect(panner.step('positionY', spot, 12).positionY).toBe(1)
  // the reference distance by the octave, the rolloff by a line, neither below its least
  expect(panner.step('refDistance', spot, 24).refDistance).toBeGreaterThan(1)
  expect(panner.step('refDistance', spot, -1e4).refDistance).toBe(0.1)
  expect(panner.step('rolloffFactor', spot, 24).rolloffFactor).toBe(2)
  expect(panner.step('rolloffFactor', spot, -1e4).rolloffFactor).toBe(0)
  expect(panner.anchors(spot).map((a) => a.text)).toEqual([
    'x 0',
    'y 0',
    'z 0',
    'ref 1',
    'rolloff 1',
  ])
  for (const [positionX, refDistance] of [
    [0, 1],
    [500, 0],
    [-3, 1e6],
  ] as const) {
    const values = { ...spot, positionX, refDistance }
    expect(panner.shapes(values, look).every((s) => s.positions.every(Number.isFinite))).toBe(true)
  }
})

const midiAt = (channel: number) => ({ channel, device: '' })

test('a MIDI input has a channel and a device, and a drag changes the channel by whole channels', async () => {
  const { midi, channelName, deviceName } = await import('../src/nodes/midi.ts')
  const none = new Set<string>()
  expect(midi.params).toEqual(['channel'])
  expect(midi.props).toEqual(['device'])
  expect(channelName(0)).toBe('all')
  expect(channelName(5)).toBe('ch 5')
  expect(deviceName('')).toBe('all devices')
  expect(midi.drag('channel', midiAt(1), { x: 0, y: 30 }, none)).toEqual(midiAt(4))
  expect(midi.drag('channel', midiAt(1), { x: 0, y: 9999 }, none)).toEqual(midiAt(16))
  expect(midi.drag('channel', midiAt(1), { x: 0, y: -9999 }, none)).toEqual(midiAt(0))
  expect(midi.drag('channel', midiAt(1), { x: 0, y: 30 }, new Set(['channel']))).toEqual(midiAt(1))
  expect(midi.zoneAt({ x: 0, y: 0 }, false)).toBe('channel')
  expect(midi.zoneAt({ x: 0, y: 0.6 }, false)).toBe('device')
  expect(midi.zoneAt({ x: 0.99, y: 0.99 }, false)).toBeUndefined()
  expect(midi.click?.('device', midiAt(1), none)?.device).not.toBe('')
  expect(midi.click?.('channel', midiAt(1), none)).toBeUndefined()
})

test('a MIDI picture has a square for each channel, lit when it is heard, and an arrow', async () => {
  const { halfShapes, CHANNELS } = await import('../src/nodes/midi.ts')
  const input = halfShapes(true, 3, look)
  const output = halfShapes(false, 0, look)
  expect(input.filter((s) => s.key.startsWith('channel'))).toHaveLength(CHANNELS)
  expect(input.filter((s) => s.layer === 1 && s.key.startsWith('channel'))).toHaveLength(1)
  expect(output.filter((s) => s.layer === 1 && s.key.startsWith('channel'))).toHaveLength(CHANNELS)
  expect(input.map((s) => s.key)).toEqual(expect.arrayContaining(['arrow', 'head']))
  // the same shapes the other way up: nothing of the output is where the input is
  const top = (shapes: typeof input) =>
    Math.max(...shapes.filter((s) => s.key === 'channel 8').flatMap((s) => [...s.positions]))
  expect(top(input)).not.toBe(top(output))
})

test('a MIDI output has no all channels, and its arrow points to the middle', async () => {
  const { midiOut, halfShapes } = await import('../src/nodes/midi.ts')
  const none = new Set<string>()
  expect(midiOut.drag('channel', midiAt(2), { x: 0, y: -9999 }, none)).toEqual(midiAt(1))
  expect(midiOut.drag('channel', midiAt(2), { x: 0, y: 9999 }, none)).toEqual(midiAt(16))
  // the name of the device is above it, where there are no squares
  expect(midiOut.zoneAt({ x: 0, y: -0.6 }, false)).toBe('device')
  expect(midiOut.zoneAt({ x: 0, y: 0.3 }, false)).toBe('channel')
  const ys = (up: boolean) =>
    halfShapes(up, 1, look)
      .find((s) => s.key === 'arrow')!
      .positions.filter((_, i) => i % 3 === 1)
  // an input's arrow starts in the middle and goes down, an output's comes from above to it
  expect(Math.max(...ys(true))).toBeCloseTo(0, 1)
  expect(Math.min(...ys(false))).toBeCloseTo(0, 1)
})

test('a monitor draws notes moving left, and a held note reaches the right edge', async () => {
  const { barsOf, WINDOW } = await import('../src/nodes/monitor.ts')
  expect(barsOf([], 3)).toEqual([])
  const [held, ended] = barsOf(
    [
      [60, 1, null],
      [72, 0, 0.5],
    ],
    2,
  )
  // the held one starts later than the one that ended, and is on to the right edge
  expect(held!.x + held!.width).toBeCloseTo(0.7)
  expect(ended!.x + ended!.width).toBeLessThan(held!.x + held!.width)
  expect(ended!.y).toBeGreaterThan(held!.y)
  // what is older than the window is gone, and what is not yet there is not drawn
  expect(barsOf([[60, 0, 1]], 1 + WINDOW + 1)).toEqual([])
  expect(barsOf([[60, 5, null]], 2)).toEqual([])
})

test('a monitor keeps its values when playing starts and stops', async () => {
  const { monitor } = await import('../src/nodes/monitor.ts')
  // the scene resets what has `idle` on a run, and the monitor's log is only there
  expect('idle' in monitor).toBe(false)
})

test('a dot on a key tells which note is sent to the keyboard, on any octave', async () => {
  const { keyboard } = await import('../src/nodes/keyboard.ts')
  const { pad } = await import('../src/nodes/pad.ts')
  const keys = { pitch: 60, range: 12 }
  const dots = (monitored: number[]) =>
    keyboard
      .shapes({ ...keys, monitored }, { ...look, reach: 3 })
      .filter((s) => s.key.startsWith('dot'))
  expect(dots([])).toEqual([])
  // C and F# of other octaves: a white and a black key, which are as wide
  expect(
    dots([36, 78])
      .map((s) => s.key)
      .toSorted(),
  ).toEqual(['dot 60', 'dot 66', 'dot 72'])
  const [white, black] = [dots([60])[0]!, dots([61])[0]!]
  const width = (s: typeof white) => {
    const xs = Array.from({ length: s.positions.length / 3 }, (_, i) => s.positions[i * 3]!)
    return Math.max(...xs) - Math.min(...xs)
  }
  expect(width(white)).toBeCloseTo(width(black), 5)
  const other = pad.shapes({ pitch: 62, monitored: [50, 74] }, look).filter((s) => s.key === 'dot')
  expect(other).toHaveLength(1)
  expect(pad.shapes({ pitch: 62, monitored: [61] }, look).some((s) => s.key === 'dot')).toBe(false)
  expect(pad.step('thru', { pitch: 62 }, 80)).toEqual({ pitch: 62 })
  expect(pad.click?.('thru', { pitch: 62 }, new Set())).toEqual({ pitch: 62, thru: false })
})

const light = (hex: string) =>
  [1, 3, 5]
    .map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0)

const ratio = (a: string, b: string) =>
  (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)

test('the dot can be seen on a white key, a black key and a key that is held, in every theme', async () => {
  const { dotColor } = await import('../src/nodes/pad.ts')
  const { themeNames, themeOf } = await import('../src/theme.ts')
  for (const name of themeNames) {
    const theme = themeOf(name)
    for (const type of ['Keyboard', 'Pad']) {
      const palette = theme.palette(type)
      for (const surface of [palette.text, palette.cap, theme.marker])
        expect(
          ratio(dotColor(surface, theme, palette), surface),
          `${name} ${surface}`,
        ).toBeGreaterThan(2)
    }
  }
})

/** What a transport reads of what plays, at a time of the page. */
const transportAt = (found: object, now: number) => {
  vi.spyOn(performance, 'now').mockReturnValue(now)
  const values = transport.read(
    {
      transport: { id: 0, bpm: 100, signature: [4, 4], bar: 1, beatInBar: 1, ...found },
    } as never,
    undefined,
  )
  vi.restoreAllMocks()
  return values!
}

test('a transport is a static square stopped, a blinking arrow while a start is waited for, and a static arrow while it plays', () => {
  const drawn = (values: object) => transport.shapes(values, look).find((s) => s.key === 'button')!
  expect(transportAt({ playing: false, starting: false }, 350)).toMatchObject({
    state: 'stopped',
    lit: true,
  })
  expect(transportAt({ playing: true, starting: false }, 350)).toMatchObject({
    state: 'playing',
    lit: true,
  })
  expect(transportAt({ playing: false, starting: true }, 0)).toMatchObject({
    state: 'starting',
    lit: true,
  })
  expect(transportAt({ playing: false, starting: true }, 350)).toMatchObject({
    state: 'starting',
    lit: false,
  })
  expect(drawn({ state: 'stopped' }).positions.length).toBe(12)
  expect(drawn({ state: 'starting' }).positions.length).toBe(9)
  expect(drawn({ state: 'starting', lit: false }).color).toBe(look.palette.offText)
  expect(drawn({ state: 'playing' }).positions.length).toBe(9)
})

test('a transport says its signature, from the code while it does not run and from what plays', () => {
  expect(transport.anchors({ beats: 3, unit: 4 }).find((a) => a.param === 'signature')!.text).toBe(
    '3/4',
  )
  expect(transport.anchors({}).find((a) => a.param === 'signature')!.text).toBe('4/4')
  expect(transport.anchors({ beats: 6, unit: 8 }).find((a) => a.param === 'signature')!.text).toBe(
    '6/8',
  )
  expect(transportAt({ playing: true, signature: [7, 8] }, 0)).toMatchObject({ beats: 7, unit: 8 })
  expect(transport.unused!({ state: 'playing' })).toContain('signature')
})
