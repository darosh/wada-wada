// The source of a buffer: the peaks of what it plays, as a waveform in a DAW.
import type { NodeLive } from '@wada-wada/graph'
import { PICTURE } from '../config.ts'
import { rectData } from '../solid.ts'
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

export const buffer = informs<Buffer>({
  read,
  shapes({ peaks }, { palette }) {
    // as high as the picture, however quiet it is
    const top = Math.max(...peaks) || 1
    const step = (2 * PICTURE.wide) / peaks.length
    return peaks.map((peak, i) => {
      // silence is still a line
      const high = Math.max(PICTURE.level / 2, (PICTURE.high * peak) / top)
      return {
        key: `peak ${i}`,
        color: palette.text,
        layer: 1,
        ...rectData(i * step - PICTURE.wide, -high, step * PICTURE.filled, 2 * high),
      }
    })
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
