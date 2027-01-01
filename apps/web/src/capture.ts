// Recording of a patch, as a file to post: the sound alone (FLAC), or the 3D view with its sound
// (MP4, else WebM).
//
// The picture is the canvas of the view: what the user sees in it, the shape of it being the view's
// own (see `SHAPES`). Each frame that the view draws is encoded as it is (WebCodecs, through
// mediabunny), with the time that the scene has at it: so the frames of the file are as evenly spaced
// as the scene's own steps, and not as the browser happened to hand them over. The sound cannot be
// given as a track out of the frame (a MediaStreamTrack cannot be sent over a port), so the frame
// sends what the first context plays as PCM. It is kept, and encoded at the end: FLAC for the sound
// alone, AAC beside the picture.
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
} from 'mediabunny'
import { diagnose, type FrameInfo } from './diagnose.ts'
import type { RecordAction, RecordReply } from '@wada-wada/sandbox'
import { encodeFlac } from './flac.ts'

export type Mode = 'audio' | 'video'

/** The shapes of a picture: the pixels that the canvas has, which are those of the file. */
export const SHAPES = {
  '16:9': { width: 1920, height: 1080 },
  '3:2': { width: 1620, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
  '9:16': { width: 1080, height: 1920 },
} as const
export type Shape = keyof typeof SHAPES

/** The frames a second of a video. */
export const FRAME_RATES = [30, 60] as const
export type FrameRate = (typeof FRAME_RATES)[number]
export const shapeNames = Object.keys(SHAPES) as Shape[]

export interface CaptureSource {
  canvas: () => HTMLCanvasElement | undefined
  /** Calls back after each frame that the view draws; gives the way to stop. */
  afterDraw?: (call: (frame: FrameInfo) => void) => () => void
  record: (action: RecordAction) => Promise<RecordReply> | undefined
  /** The take of a stream out of the code, as `record` is that of the output. */
  streamRecord: (node: string, action: RecordAction) => Promise<RecordReply | undefined> | undefined
  /** The frames a second that the picture is drawn at. */
  fps: () => FrameRate
  /** What the file is called, before its time: the name of the patch. */
  name: () => string
  /** The sound ends with a long fade out. */
  fadeOut: () => boolean
}

/** What there is to record is not there yet: the take is armed and waits for a run. */
export class NothingPlays extends Error {
  constructor() {
    super('nothing plays')
  }
}

/** How often the frame is asked for what it heard, in ms. A block is 2048 frames, 43 ms at 48 kHz. */
const POLL = 40
/** The fade at each end of a take, in s, so that it does not start or end with a click. */
export const FADE = 0.025
/** The longer fade at the end of a take, in s, when the option is on. */
export const FADE_OUT = 0.75

/**
 * Fades the start and the end of a take, in place: blocks of left and right alternating.
 * The end fades for `out` seconds, the start always for `FADE`.
 */
export function fadeBlocks(blocks: readonly Float32Array[], rate: number, out = FADE) {
  let frames = 0
  for (const block of blocks) frames += block.length / 2
  // never more than half of it each, or a short take would be silent
  const half = Math.floor(frames / 2)
  const head = Math.min(Math.round(FADE * rate), half)
  const tail = Math.min(Math.round(out * rate), half)
  if (!head && !tail) return
  let at = 0
  for (const block of blocks) {
    for (let i = 0; i < block.length / 2; i++, at++) {
      const gain = Math.min(1, head ? at / head : 1, tail ? (frames - 1 - at) / tail : 1)
      if (gain < 1) {
        block[2 * i] = block[2 * i]! * gain
        block[2 * i + 1] = block[2 * i + 1]! * gain
      }
    }
  }
}

export interface Take {
  /** Ends it and saves the file. Returns its name. */
  stop(): Promise<string | undefined>
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

/** The name of a file of a take: that of the patch, with the time. */
export function save(blob: Blob, extension: string, patch: string) {
  const base =
    patch
      .replace(/\.\w+$/, '')
      .replace(/[^\p{L}\p{N}._-]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'wada-wada'
  const name = `${base}-${stamp()}.${extension}`
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  return name
}

/** What the frames of a take say of it, in the console. */
function report(frames: readonly FrameInfo[], name: string, fps: number) {
  if (frames.length) console.info(`[recording] ${name}`, diagnose(frames, 1000 / fps))
}

/** The picture and the sound of a take, written to a file of its own as they come. */
export async function openVideo(canvas: HTMLCanvasElement, rate: number, fps: number) {
  const video = await getFirstEncodableVideoCodec(['avc', 'vp9'], {
    width: canvas.width,
    height: canvas.height,
  })
  const audio = await getFirstEncodableAudioCodec(['aac', 'opus'], {
    numberOfChannels: 2,
    sampleRate: rate,
  })
  if (!video || !audio) throw new Error('this browser cannot encode video')
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const picture = new CanvasSource(canvas, { codec: video, bitrate: 8_000_000 })
  const sound = new AudioBufferSource({ codec: audio, bitrate: 192_000 })
  output.addVideoTrack(picture, { frameRate: fps })
  output.addAudioTrack(sound)
  await output.start()
  return { output, picture, sound }
}

/** A block of the sound, left and right alternating, as a buffer to encode. */
export function bufferOf(block: Float32Array, rate: number) {
  const length = block.length / 2
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: rate })
  const left = buffer.getChannelData(0)
  const right = buffer.getChannelData(1)
  for (let i = 0; i < length; i++) {
    left[i] = block[2 * i]!
    right[i] = block[2 * i + 1]!
  }
  return buffer
}

/**
 * Starts a take. Rejects with `NothingPlays` when nothing runs, and with why else it cannot.
 * `onend` is called when the take ends by itself (a new run), after it saved.
 */
export async function startTake(
  source: CaptureSource,
  mode: Mode,
  onend: (name: string | undefined) => void,
): Promise<Take> {
  const canvas = mode === 'video' ? source.canvas() : undefined
  if (mode === 'video' && !canvas) throw new Error('no 3D view to record')
  const first = await source.record('start')
  if (!first) throw new NothingPlays()
  if (first.error)
    throw first.error === 'nothing plays' ? new NothingPlays() : new Error(first.error)
  const rate = first.rate
  const began = performance.now()
  const kept: Float32Array[] = []

  const fps = source.fps()
  const file = canvas ? await openVideo(canvas, rate, fps) : undefined
  const frames: FrameInfo[] = []
  const adding: Promise<void>[] = []
  let failure: unknown
  // each frame as it is drawn, at the time of the scene: the first is where it was in the sound
  const still = file
    ? source.afterDraw?.((frame) => {
        frames.push(frame)
        const time =
          (frame.scene - frames[0]!.scene) / 1000 + Math.max(0, frames[0]!.at - began) / 1000
        adding.push(
          file.picture.add(time, 1 / fps).catch((error: unknown) => void (failure ??= error)),
        )
      })
    : undefined
  if (file && !still) throw new Error('no way to take the frames of the 3D view')

  let finished: Promise<string | undefined> | undefined
  const stop = () =>
    (finished ??= (async () => {
      clearInterval(timer)
      const last = await source.record('stop')
      if (last) kept.push(...last.chunks)
      if (!kept.length) return undefined
      fadeBlocks(kept, rate, source.fadeOut() ? FADE_OUT : FADE)
      if (!file) return save(encodeFlac(kept, rate), 'flac', source.name())
      still?.()
      await Promise.all(adding)
      file.picture.close()
      for (const block of kept) await file.sound.add(bufferOf(block, rate))
      file.sound.close()
      await file.output.finalize()
      if (failure) throw failure
      const buffer = file.output.target.buffer
      if (!buffer) return undefined
      const name = save(new Blob([buffer], { type: 'video/mp4' }), 'mp4', source.name())
      report(frames, name, fps)
      return name
    })())

  const timer = setInterval(() => {
    void source.record('drain')?.then((heard) => {
      if (!heard || finished) return
      kept.push(...heard.chunks)
      if (heard.ended) void stop().then(onend)
    })
  }, POLL)

  return { stop }
}
