// Runs the import off the page, so that a big file does not freeze it.
import {
  Cancelled,
  importMidi,
  MidiError,
  type ImportResult,
  type Progress,
} from '@wada-wada/mini-midi'

export type ToWorker = { type: 'start'; bytes: Uint8Array; fidelity: number } | { type: 'cancel' }
export type FromWorker =
  | { type: 'progress'; progress: Progress }
  | { type: 'done'; result: ImportResult }
  | { type: 'error'; message: string }
  | { type: 'cancelled' }

const controller = new AbortController()
const post = (message: FromWorker) => postMessage(message)

self.addEventListener('message', async ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'cancel') return controller.abort()
  try {
    const result = await importMidi(
      data.bytes,
      { fidelity: data.fidelity },
      (progress) => post({ type: 'progress', progress }),
      controller.signal,
    )
    post({ type: 'done', result })
  } catch (error) {
    if (error instanceof Cancelled) post({ type: 'cancelled' })
    else if (error instanceof MidiError) post({ type: 'error', message: error.message })
    else post({ type: 'error', message: `the import failed: ${(error as Error).message}` })
  }
})
