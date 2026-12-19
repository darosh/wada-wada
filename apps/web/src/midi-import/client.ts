// The page's side of the import: reads the dropped file, starts the worker, and turns what it
// says into a state for the card to show.
import type { ImportedClip, ImportResult, Progress, Stage } from '@wada-wada/mini-midi'
import type { FromWorker, ToWorker } from './worker.ts'

export const STAGES: Stage[] = ['read', 'split', 'convert', 'optimize', 'write']

export interface StageState {
  done: number
  total: number
  /** Milliseconds since the start of the import, when the stage first reported. */
  from: number
  /** The same, when it last reported. */
  ms: number
}

export interface ImportState {
  file: { name: string; size: number }
  stages: Partial<Record<Stage, StageState>>
  current?: Stage
  /** The clip that is being worked on. */
  clip?: string
  result?: ImportResult
  error?: string
  cancelled?: boolean
}

/** What a file dragged over the page may be for. `either` when the browser tells nothing yet. */
export type Dropped = 'midi' | 'js' | 'either'

/**
 * What the files of a drag are, by name when the browser tells it (when they are let go), else
 * by the type of the item (while they are dragged), else `either`. Other files are `undefined`.
 */
export function droppedKind(transfer: DataTransfer | null): Dropped | undefined {
  if (!transfer || ![...transfer.types].includes('Files')) return
  const names = [...transfer.files].map((file) => file.name)
  if (names.length) {
    if (names.some(isMidiName)) return 'midi'
    return names.some(isScriptName) ? 'js' : undefined
  }
  const types = [...transfer.items].map((item) => item.type)
  if (types.some((type) => /midi/.test(type))) return 'midi'
  // text is taken as a script too: people send them as `.js.txt`
  if (types.some((type) => /javascript|^text\/plain$/.test(type))) return 'js'
  // a type that is known and is not one of these: a picture, JSON, text
  return types.length && types.every(Boolean) ? undefined : 'either'
}

export const isScriptName = (name: string) => /\.(m?js|txt)$/i.test(name)
export const isMidiName = (name: string) => /\.midi?$/i.test(name)

export interface Running {
  cancel(): void
  /** The result, or nothing when it failed or was cancelled. */
  done: Promise<ImportResult | undefined>
}

export function importFile(
  file: File,
  fidelity: number,
  update: (state: ImportState) => void,
): Running {
  const state: ImportState = { file: { name: file.name, size: file.size }, stages: {} }
  const emit = () => update({ ...state, stages: { ...state.stages } })
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  // a Worker has no target origin, that is for windows
  // oxlint-disable-next-line unicorn/require-post-message-target-origin
  const send = (message: ToWorker) => worker.postMessage(message)
  let finish: (result: ImportResult | undefined) => void
  const done = new Promise<ImportResult | undefined>((resolve) => (finish = resolve))
  const end = (result?: ImportResult) => {
    worker.terminate()
    finish(result)
  }
  const progress = ({ stage, done, total, clip, elapsedMs }: Progress) => {
    state.current = stage
    state.stages[stage] = {
      done,
      total,
      from: state.stages[stage]?.from ?? elapsedMs,
      ms: elapsedMs,
    }
    if (clip) state.clip = clip
  }
  worker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
    switch (data.type) {
      case 'progress':
        progress(data.progress)
        break
      case 'done':
        state.result = data.result
        state.current = undefined
        state.clip = undefined
        break
      case 'error':
        state.error = data.message
        state.current = undefined
        break
      case 'cancelled':
        state.cancelled = true
        state.current = undefined
        break
    }
    emit()
    if (data.type === 'done') end(data.result)
    else if (data.type === 'error' || data.type === 'cancelled') end()
  })
  worker.addEventListener('error', (event) => {
    state.error = `the import failed: ${event.message}`
    state.current = undefined
    emit()
    end()
  })
  emit()
  void file.arrayBuffer().then(
    (buffer) => {
      const bytes = new Uint8Array(buffer)
      send({ type: 'start', bytes, fidelity })
    },
    () => {
      state.error = 'the file could not be read'
      emit()
      end()
    },
  )
  return { cancel: () => send({ type: 'cancel' }), done }
}

export type { ImportedClip, ImportResult }
