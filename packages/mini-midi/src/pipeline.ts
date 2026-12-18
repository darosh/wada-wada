// The whole import: bytes of a MIDI file to clips of mini-notation, in stages that report
// their progress, can be cancelled, and let the event loop run so that a page stays alive.
import { meterOf, toBarClips } from './meter.ts'
import { naivePattern, optimizeClip, WORK_UNITS } from './optimize.ts'
import { MidiError, readMidi } from './read.ts'

export type Stage = 'read' | 'split' | 'convert' | 'optimize' | 'write'

export interface Progress {
  stage: Stage
  done: number
  total: number
  /** The clip that is being worked on, in the stages that go clip by clip. */
  clip?: string
  elapsedMs: number
}

export interface ImportedClip {
  name: string
  /** 0 to 15. */
  channel: number
  /** A string, or an array of strings for a clip that has voices that play at once. */
  pattern: string | string[]
  notes: number
  bars: number
  /** The length of the pattern, written naively and as it is now. */
  chars: { before: number; after: number }
  /** Share of the notes of the file that the pattern has, 0 to 1. */
  fidelity: number
}

export interface ImportResult {
  /** Cycles, which are bars, per second. */
  cps: number
  bpm: number
  /** `4/4`. */
  meter: string
  clips: ImportedClip[]
  warnings: string[]
  /** What the file has that is not in the clips. */
  dropped: string[]
}

export interface ImportOptions {
  /** How much of the notes must stay, 0 to 1. Default 0.95. */
  fidelity?: number
}

export class Cancelled extends Error {
  constructor() {
    super('cancelled')
  }
}

export const MAX_CLIPS = 64
export const MAX_BARS = 1000
const SLICE_MS = 12

export async function importMidi(
  bytes: Uint8Array,
  { fidelity = 0.95 }: ImportOptions = {},
  onProgress?: (progress: Progress) => void,
  signal?: AbortSignal,
): Promise<ImportResult> {
  const started = performance.now()
  let lastYield = started
  const check = () => {
    if (signal?.aborted) throw new Cancelled()
  }
  /** Lets the event loop run when a slice of work is used up, or when `force`d. */
  const pause = async (force = false) => {
    check()
    const now = performance.now()
    if (force || now - lastYield > SLICE_MS) {
      await new Promise<void>((resolve) => setTimeout(resolve))
      lastYield = performance.now()
      check()
    }
  }
  const report = (stage: Stage, done: number, total: number, clip?: string) =>
    onProgress?.({ stage, done, total, clip, elapsedMs: performance.now() - started })

  check()
  report('read', 0, 1)
  const data = readMidi(bytes)
  report('read', 1, 1)
  await pause(true)

  report('split', 0, 1)
  if (data.clips.length === 0) throw new MidiError('no notes in this file')
  if (data.clips.length > MAX_CLIPS)
    throw new MidiError(`too many clips (${data.clips.length}), the limit is ${MAX_CLIPS}`)
  report('split', 1, 1)
  await pause(true)

  const meter = meterOf(data)
  const clips = toBarClips(data, meter)
  for (const clip of clips)
    if (clip.bars > MAX_BARS)
      throw new MidiError(`${clip.name} is ${clip.bars} bars long, the limit is ${MAX_BARS}`)
  const before: number[] = []
  report('convert', 0, clips.length)
  for (const [i, clip] of clips.entries()) {
    await pause()
    before.push(naivePattern(clip, meter.quarters).length)
    report('convert', i + 1, clips.length, clip.name)
  }
  await pause(true)

  const total = clips.length * WORK_UNITS
  let done = 0
  report('optimize', 0, total)
  const imported: ImportedClip[] = []
  const warnings: string[] = []
  for (const [i, clip] of clips.entries()) {
    const optimized = await optimizeClip(clip, meter.quarters, { fidelity }, async () => {
      await pause()
      report('optimize', ++done, total, clip.name)
    })
    if (optimized.search === 'greedy')
      warnings.push(
        `${clip.name} has more than 400 bars: repeats of bars are found by the greedy search, so the pattern may be longer than it could be`,
      )
    imported.push({
      name: clip.name,
      channel: clip.channel,
      pattern: optimized.layers.length === 1 ? optimized.layers[0]! : optimized.layers,
      notes: clip.notes.length,
      bars: clip.bars,
      chars: { before: before[i]!, after: optimized.pattern.length },
      fidelity: optimized.fidelity,
    })
  }
  await pause(true)

  report('write', 0, 1)
  if (meter.tempoChanges > 0)
    warnings.unshift(
      `tempo changes are ignored: the first tempo is used (${Math.round(meter.bpm * 10) / 10} bpm)`,
    )
  const result: ImportResult = {
    cps: meter.cps,
    bpm: meter.bpm,
    meter: meter.signature,
    clips: imported,
    warnings,
    dropped: ['velocity', 'controllers and pitch bend', 'program changes'],
  }
  report('write', 1, 1)
  return result
}
