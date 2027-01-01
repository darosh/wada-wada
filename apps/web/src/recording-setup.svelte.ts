// The recording of the app, made for its session and its 3D view: what the app wires of it, so that the app has it in one place.
import { onDestroy } from 'svelte'
import type { CaptureSource, FrameRate, Shape } from './capture.ts'
import { Recording, type RecordingHost } from './recording.svelte.ts'
import type { Session } from './session.svelte.ts'

/** What of the 3D view a recording takes. */
interface View {
  canvas(): HTMLCanvasElement | undefined
  afterDraw(call: Parameters<NonNullable<CaptureSource['afterDraw']>>[0]): () => void
  setShape: RecordingHost['setShape']
}

/** What the app says of itself at the time, not when this is made. */
export interface RecordingNow {
  view: () => View | undefined
  name: () => string
  fadeOut: () => boolean
  shape: () => Shape
  fps: () => FrameRate
  /** Recorders of the code make takes. */
  recorders: () => boolean
  /** Play renders the code offline. */
  offline: () => boolean
}

/** Call while a component starts: it makes effects. */
export function setupRecording(session: Session, now: RecordingNow) {
  const { view } = now
  const recording = new Recording({
    source: {
      canvas: () => view()?.canvas(),
      afterDraw: (call) => view()?.afterDraw(call) ?? (() => {}),
      record: (action) => session.record(action),
      streamRecord: (node, action) => session.streamRecord(node, action),
      fps: now.fps,
      name: now.name,
      fadeOut: now.fadeOut,
    },
    playing: () => session.playing && !session.silent,
    shape: now.shape,
    fps: now.fps,
    setShape: (box) => view()?.setShape(box),
  })
  onDestroy(() => recording.destroy())
  // the takes that recorders of the code finish are saved as they come, and the sign says those that are on
  session.onTake = (take) => recording.recorders.add(take)
  $effect(() => {
    session.recorders = now.recorders()
  })
  // a run begins as the switch is when it begins; a change does not touch the one that plays
  $effect(() => {
    session.offline = now.offline()
  })
  session.onRendered = (seconds) => recording.tell(`rendered ${Math.round(seconds)} s offline`)
  $effect(() => recording.sign.update(session.live))
  // a shape that is chosen while a take is armed is the one that it gets
  $effect(() => {
    // read, so that a change of either is looked at
    now.shape()
    now.fps()
    recording.refit()
  })
  return recording
}
