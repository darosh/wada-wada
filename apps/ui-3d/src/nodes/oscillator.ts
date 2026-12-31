// The oscillator: its wave, tighter the higher it is, with its controls around it.
import type { NodeLive } from '@wada-wada/graph'
import { ARCS, KNOB, PICTURE, SEGMENTS } from '../config.ts'
import { rectData, lineData, type Mesh, type Point } from '../solid.ts'
import type { Look, NodeKind } from './kind.ts'
import {
  control,
  DETUNE,
  hz,
  onArc,
  onZone,
  rounded,
  turnDetune,
  typeMarks,
  type Shape,
} from './shape.ts'

/** Not `custom`, which can only be set with a wave. */
const TYPES = ['sine', 'square', 'sawtooth', 'triangle'] as const

interface Oscillator {
  type: OscillatorType
  frequency: number
  detune: number
  /** One cycle of a custom wave. */
  cycle?: number[]
}

/** The ends of the arc of the frequency, which is logarithmic. */
const LOW = 0.01
const HIGH = 20_000

const within = (x: number) => Math.min(1, Math.max(0, x))
const arcX = (frequency: number) =>
  frequency ? within(Math.log(Math.abs(frequency) / LOW) / Math.log(HIGH / LOW)) : 0

/** How many cycles are shown. */
export const cyclesOf = (frequency: number) =>
  1 + 4 * (frequency ? within(Math.log10(Math.abs(frequency) / 20) / 3) : 0)

const part = (x: number) => x - Math.floor(x)

/** Each wave a `u` of a cycle into it, and where in a cycle it has a corner. */
const waves: Record<string, { at: (u: number) => number; corners: number[] }> = {
  sine: { at: (u) => Math.sin(2 * Math.PI * u), corners: [] },
  square: { at: (u) => (part(u) < 0.5 ? 1 : -1), corners: [0, 0.5] },
  sawtooth: { at: (u) => 2 * part(u + 0.5) - 1, corners: [0.5] },
  triangle: { at: (u) => 1 - 4 * Math.abs(part(u + 0.25) - 0.5), corners: [0.25, 0.75] },
}

/** A wave that is known at even places of its cycle, with lines between them. */
const sampled = (cycle: number[]) => ({
  at(u: number) {
    const x = part(u) * cycle.length
    const i = Math.floor(x)
    const next = cycle[(i + 1) % cycle.length]!
    return cycle[i % cycle.length]! + (x - i) * (next - cycle[i % cycle.length]!)
  },
  corners: [] as number[],
})

/**
 * A wave from x -1 to 1 + 2 / cycles, with y from -1 to 1: one cycle more than is shown, so that it
 * can drift by one. Corners are exactly on points, and a jump has one on each side.
 */
export function baseWave(type: OscillatorType, cycles: number, cycle?: number[]) {
  const { at, corners } = cycle ? sampled(cycle) : (waves[type] ?? waves.sine!)
  const span = cycles + 1
  const point = (u: number, y = at(u)): Point => [(2 * u) / cycles - 1, y]
  if (!corners.length) {
    const count = Math.ceil((SEGMENTS.wave * span) / cycles)
    return Array.from({ length: count }, (_, i) => point((span * i) / (count - 1)))
  }
  const found: Point[] = [point(0)]
  for (let whole = 0; whole < span; whole++)
    for (const corner of corners) {
      const u = whole + corner
      if (u <= 0 || u >= span) continue
      const [before, after] = [at(u - 1e-9), at(u + 1e-9)]
      if (Math.abs(after - before) > 1) found.push(point(u, before), point(u, after))
      else found.push(point(u))
    }
  // the value before the end, as a jump may be right on it
  found.push(point(span, at(span - 1e-9)))
  return found
}

/** What is made of a wave once, for each wave: it only drifts after that. */
interface Kept {
  /** The line of the wave, two vertices a point. */
  mesh: Mesh
  /** The `uv` of each vertex for the shader. */
  uvs: Float32Array
}

const keptWaves = new Map<string, Kept>()
const customWaves = new WeakMap<number[], number>()
let customCount = 0

function keptWave(type: OscillatorType, cycles: number, cycle?: number[]): Kept {
  let custom = ''
  if (cycle) {
    if (!customWaves.has(cycle)) customWaves.set(cycle, customCount++)
    custom = `#${customWaves.get(cycle)}`
  }
  const key = `${type} ${cycles}${custom}`
  let found = keptWaves.get(key)
  if (!found) {
    const base = baseWave(type, cycles, cycle)
    const points = base.map(([x, y]): Point => [PICTURE.wide * x, PICTURE.high * PICTURE.swing * y])
    const mesh = lineData(points, PICTURE.curve)
    const uvs = new Float32Array((mesh.positions.length / 3) * 2)
    for (let v = 0; v < uvs.length / 2; v++) {
      uvs[v * 2] = mesh.positions[v * 3]!
      uvs[v * 2 + 1] = (2 * PICTURE.wide) / cycles
    }
    found = { mesh, uvs }
    if (keptWaves.size >= 64) keptWaves.clear()
    keptWaves.set(key, found)
  }
  return found
}

function read({ params, settings, cycle }: NodeLive): Oscillator | undefined {
  const { frequency, detune } = params
  // a custom wave has no value to its type, only the kind of its data
  const type = settings.type?.data === 'PeriodicWave' ? 'custom' : settings.type?.value
  if (!frequency || !detune || typeof type !== 'string') return
  return {
    type: type as OscillatorType,
    frequency: rounded(frequency.value),
    detune: rounded(detune.value),
    ...(cycle && { cycle }),
  }
}

function shapes(values: Oscillator, { palette, off, chosen, hover }: Look): Shape[] {
  const { type, frequency, detune, cycle } = values
  const color = off.has('frequency') ? palette.offText : palette.text
  const arc = (name: string) => palette[off.has(name) ? 'off' : 'control']
  const lit = (zone: string) => (hover === zone ? palette.off : undefined)
  // made once for a wave, and slid by the shader: only a change of the wave makes it again
  const kept = keptWave(type, cyclesOf(frequency), cycle)
  const wave = { ...kept.mesh, uvs: kept.uvs, drift: true }
  return [
    {
      key: 'level',
      color: lit('picture') ?? palette.track,
      layer: 0,
      ...rectData(-PICTURE.wide, -PICTURE.level / 2, 2 * PICTURE.wide, PICTURE.level),
    },
    { key: 'wave', color, layer: 1, ...wave },
    ...control(
      'frequency',
      ARCS.lower,
      arcX(frequency),
      arc('frequency'),
      palette,
      lit('frequency'),
    ),
    ...typeMarks(TYPES, type, palette, off.has('type'), lit('type')),
    ...(chosen
      ? control(
          'detune',
          ARCS.detune,
          0.5 + detune / (2 * DETUNE),
          arc('detune'),
          palette,
          lit('detune'),
        )
      : []),
  ]
}

/** The type this many after another, around the end. */
const next = (type: OscillatorType, steps: number) => {
  const at = TYPES.indexOf(type as (typeof TYPES)[number])
  return TYPES[(((at + steps) % TYPES.length) + TYPES.length) % TYPES.length]!
}

function step(param: string, from: Oscillator, pixels: number): Oscillator {
  const steps = Math.trunc(pixels / KNOB.perType)
  if (param === 'type') return steps ? { ...from, type: next(from.type, steps) } : from
  if (!pixels) return from
  if (param === 'detune') return { ...from, detune: turnDetune(from.detune, pixels) }
  // by octaves from where it is, so that an LFO and an audible tone move alike
  const frequency = (from.frequency || 1) * 2 ** (pixels / KNOB.octave)
  return { ...from, frequency: rounded(Math.min(HIGH, Math.max(-HIGH, frequency))) }
}

function drag(
  zone: string,
  from: Oscillator,
  { x }: { x: number; y: number },
  off: ReadonlySet<string>,
) {
  const param = zone === 'picture' ? 'frequency' : zone
  // a type is turned by a click, not by a drag
  if (param === 'type' || off.has(param)) return from
  // across, for the picture too: it has the one value, and its cursor tells that
  return step(param, from, x)
}

export const oscillator: NodeKind<Oscillator> = {
  params: ['frequency', 'detune'],
  props: ['type'],
  read,
  shapes,
  anchors: ({ type, frequency, detune }) => [
    {
      param: 'frequency',
      text: hz(frequency),
      ...onArc(ARCS.lower, arcX(frequency)),
      slot: { side: 'left', level: 1.3 },
    },
    {
      param: 'type',
      text: type,
      ...onArc(
        ARCS.type,
        (Math.max(0, TYPES.indexOf(type as (typeof TYPES)[number])) + 0.5) / TYPES.length,
      ),
      slot: { side: 'left', level: -1.4 },
    },
    {
      param: 'detune',
      text: `${detune} ct`,
      ...onArc(ARCS.detune, 0.5 + detune / (2 * DETUNE)),
      slot: { side: 'right', level: -1.9 },
    },
  ],
  unused: ({ type }) => (type === 'custom' ? ['type'] : []),
  zoneAt(at, chosen) {
    if (Math.hypot(at.x, at.y) <= KNOB.picture) return 'picture'
    if (onZone(at, ARCS.lower)) return 'frequency'
    if (onZone(at, ARCS.type)) return 'type'
    if (chosen && onZone(at, ARCS.detune)) return 'detune'
  },
  cursor(zone, off) {
    if (off.has(zone === 'picture' ? 'frequency' : zone)) return
    return zone === 'type' ? 'turn' : 'across'
  },
  step,
  drag,
  click(zone, from, off) {
    if (zone !== 'type') return
    if (off.has('type')) return from
    return { ...from, type: next(from.type, 1) }
  },
}
