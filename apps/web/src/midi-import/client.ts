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

/** Whether the files of a drag may be MIDI: by name when the browser tells it, else maybe. */
export function mayBeMidi(transfer: DataTransfer | null): boolean {
  if (!transfer || ![...transfer.types].includes('Files')) return false
  const files = [...transfer.files]
  return files.length === 0 || files.some((file) => isMidiName(file.name))
}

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
  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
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
  }
  worker.onerror = (event) => {
    state.error = `the import failed: ${event.message}`
    state.current = undefined
    emit()
    end()
  }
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
