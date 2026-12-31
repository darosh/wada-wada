// The analyser: what it hears, as a wave or as a spectrum, with its properties.
import type { NodeLive } from '@wada-wada/graph'
import { ARCS, KNOB, PICTURE } from '../config.ts'
import { rectData, lineData, type Point } from '../solid.ts'
import type { Anchor, Look, NodeKind } from './kind.ts'
import { onArc, onZone, rounded, typeMarks, type Shape } from './shape.ts'

/** What it shows: of the view, not of the code. */
const MODES = ['wave', 'spectrum'] as const
type Mode = (typeof MODES)[number]

const PROPS = ['fftSize', 'smoothingTimeConstant', 'minDecibels', 'maxDecibels'] as const

type Analyser = Record<(typeof PROPS)[number], number> & {
  mode: Mode
  wave: number[]
  spectrum: number[]
}

function read({ settings, analysis }: NodeLive, last?: Analyser): Analyser | undefined {
  const found = PROPS.map((name) => settings[name]?.value)
  if (!found.every((value) => typeof value === 'number')) return
  const [fftSize, smoothing, min, max] = found as number[]
  return {
    mode: last?.mode ?? 'wave',
    fftSize: fftSize!,
    smoothingTimeConstant: rounded(smoothing!),
    minDecibels: rounded(min!),
    maxDecibels: rounded(max!),
    wave: analysis?.wave ?? Array(128).fill(0),
    spectrum: analysis?.spectrum ?? Array(64).fill(0),
  }
}

/** The values from -1 to 1 or 0 to 1 as points across the picture. */
function curve({ mode, wave, spectrum }: Analyser): Point[] {
  const values = mode === 'wave' ? wave : spectrum
  return values.map((value, i) => [
    PICTURE.wide * ((2 * i) / (values.length - 1) - 1),
    mode === 'wave'
      ? PICTURE.high * Math.min(1, Math.max(-1, value))
      : PICTURE.high * (2 * value - 1),
  ])
}

function shapes(values: Analyser, { palette, hover }: Look): Shape[] {
  // the line of no signal: in the middle of a wave, under a spectrum
  const base = values.mode === 'wave' ? 0 : -PICTURE.high
  return [
    {
      key: 'level',
      color: palette.track,
      layer: 0,
      ...rectData(-PICTURE.wide, base - PICTURE.level / 2, 2 * PICTURE.wide, PICTURE.level),
    },
    { key: 'curve', color: palette.text, layer: 1, ...lineData(curve(values), PICTURE.curve) },
    ...typeMarks(MODES, values.mode, palette, false, hover === 'mode' ? palette.off : undefined),
  ]
}

const other = (mode: Mode): Mode => (mode === 'wave' ? 'spectrum' : 'wave')

function anchors(values: Analyser): Anchor[] {
  return [
    {
      param: 'mode',
      text: values.mode,
      ...onArc(ARCS.type, (MODES.indexOf(values.mode) + 0.5) / MODES.length),
      slot: { side: 'left', level: -1.4 },
    },
    {
      param: 'fftSize',
      text: `fft ${values.fftSize}`,
      x: -0.7,
      y: 0.45,
      slot: { side: 'left', level: 1.3 },
    },
    {
      param: 'smoothingTimeConstant',
      text: `smooth ${values.smoothingTimeConstant}`,
      x: 0.6,
      y: -0.55,
      slot: { side: 'right', level: -1.7 },
    },
    {
      param: 'maxDecibels',
      text: `max ${values.maxDecibels} dB`,
      x: 0.75,
      y: -0.3,
      slot: { side: 'right', level: -0.8 },
    },
    {
      param: 'minDecibels',
      text: `min ${values.minDecibels} dB`,
      x: 0.65,
      y: 0.5,
      slot: { side: 'right', level: 1.3 },
    },
  ]
}

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

function step(param: string, from: Analyser, pixels: number): Analyser {
  const steps = Math.trunc(pixels / KNOB.perType)
  if (param === 'mode') return steps % 2 ? { ...from, mode: other(from.mode) } : from
  // a power of two
  if (param === 'fftSize')
    return { ...from, fftSize: 2 ** within(Math.log2(from.fftSize) + steps, 5, 15) }
  if (!pixels) return from
  if (param === 'smoothingTimeConstant')
    return {
      ...from,
      smoothingTimeConstant: rounded(
        within(from.smoothingTimeConstant + pixels / KNOB.across, 0, 1),
      ),
    }
  const db = pixels / KNOB.perDb
  // the least stays below the most
  if (param === 'minDecibels')
    return {
      ...from,
      minDecibels: Math.round(within(from.minDecibels + db, -200, from.maxDecibels - 1)),
    }
  return {
    ...from,
    maxDecibels: Math.round(within(from.maxDecibels + db, from.minDecibels + 1, 0)),
  }
}

export const analyser: NodeKind<Analyser> = {
  params: [],
  // the mode is not in the code, the app keeps it in the block
  props: [...PROPS, 'mode'],
  read,
  shapes,
  anchors,
  // only the marks on top: the rest of it moves the node
  zoneAt: (at) => (onZone(at, ARCS.type) ? 'mode' : undefined),
  cursor: (zone) => (zone === 'mode' ? 'turn' : undefined),
  step,
  drag: (_, from) => from,
  click: (zone, from) => (zone === 'mode' ? { ...from, mode: other(from.mode) } : undefined),
}
