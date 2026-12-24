// The source of a buffer: the peaks of what it plays, as a waveform in a DAW.
import type { NodeLive } from '@wada-wada/graph'
import { PICTURE } from '../config.ts'
import { rectData, type Mesh } from '../solid.ts'
import { informs } from './info.ts'
import { rounded } from './shape.ts'

interface Buffer {
  peaks: number[]
  /** How long it is, as text. */
  length: string
  playbackRate?: number
  detune?: number
  loop?: boolean
  loopStart?: number
  loopEnd?: number
}

function read({ peaks, settings, params }: NodeLive): Buffer | undefined {
  if (!peaks) return
  const length = /[\d.]+ s$/.exec(settings.buffer?.data ?? '')?.[0] ?? ''
  const [loop, start, end] = [
    settings.loop?.value,
    settings.loopStart?.value,
    settings.loopEnd?.value,
  ]
  return {
    peaks,
    length,
    ...(params.playbackRate && { playbackRate: rounded(params.playbackRate.value) }),
    ...(params.detune && { detune: rounded(params.detune.value) }),
    ...(typeof loop === 'boolean' && { loop }),
    ...(typeof start === 'number' && { loopStart: rounded(start) }),
    ...(typeof end === 'number' && { loopEnd: rounded(end) }),
  }
}

/** The name of a value, or nothing when the node has none. */
const named = (
  param: string,
  value: string | number | boolean | undefined,
  side: 'left' | 'right',
  level: number,
  text = `${param} ${value}`,
) =>
  value === undefined
    ? []
    : [{ param, text, x: side === 'left' ? -0.65 : 0.65, y: level / 2, slot: { side, level } }]

/** Meshes as one. */
const joined = (meshes: Mesh[]): Mesh => {
  const positions = new Float32Array(meshes.reduce((sum, m) => sum + m.positions.length, 0))
  const indices = new Uint32Array(meshes.reduce((sum, m) => sum + m.indices.length, 0))
  let at = 0
  let into = 0
  for (const mesh of meshes) {
    const first = at / 3
    positions.set(mesh.positions, at)
    for (let i = 0; i < mesh.indices.length; i++) indices[into + i] = first + mesh.indices[i]!
    at += mesh.positions.length
    into += mesh.indices.length
  }
  return { positions, indices }
}

export const buffer = informs<Buffer>({
  read,
  shapes({ peaks }, { palette }) {
    // as high as the picture, however quiet it is
    const top = Math.max(...peaks) || 1
    const step = (2 * PICTURE.wide) / peaks.length
    // silence is still a line
    const highs = peaks.map((peak) => Math.max(PICTURE.capHigh / 2, (PICTURE.high * peak) / top))
    // a stripe has the room from the middle of the gap before it to that after it, so that
    // the picture is the same on both sides
    const gap = step * (1 - PICTURE.filled)
    const stripes = highs.map((high, i) => ({
      key: `peak ${i}`,
      color: palette.off,
      layer: 1,
      ...rectData(i * step - PICTURE.wide + gap / 2, -high, step * PICTURE.filled, 2 * high),
    }))
    // The peaks stand out as caps on the stripes, `PICTURE.cap` of their room wide, with
    // their outer edge on the edge of the stripe. The caps of one side are a mesh of their
    // own, of a shape that does not change: where there is no peak, those of both sides
    // overlap.
    const caps = (side: 1 | -1) =>
      joined(
        highs.map((high, i) =>
          rectData(
            (i + (1 - PICTURE.cap) / 2) * step - PICTURE.wide,
            side < 0 ? -high : high - PICTURE.capHigh,
            step * PICTURE.cap,
            PICTURE.capHigh,
          ),
        ),
      )
    return [
      ...stripes,
      { key: 'top', color: palette.text, layer: 2, ...caps(-1) },
      { key: 'bottom', color: palette.text, layer: 2, ...caps(1) },
    ]
  },
  anchors({ length, playbackRate, detune, loop, loopStart, loopEnd }) {
    return [
      ...named('buffer', length, 'right', 0.9, length),
      ...named('playbackRate', playbackRate, 'left', -0.5),
      ...named('detune', detune, 'left', 0.5),
      ...named('loop', loop, 'right', -0.9),
      ...named('loopStart', loopStart, 'right', -0.3),
      ...named('loopEnd', loopEnd, 'right', 0.3),
    ]
  },
})
