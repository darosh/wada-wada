// Runs `frame` in the page of the test itself, and not in an iframe: then its code is a file that
// coverage can see. It is told what the app tells it, over a channel, with code traced as the
// sandbox traces it.
import { mixOf, stripMeta } from '@wada-wada/graph'
import { splitFiles, trace } from '@wada-wada/trace'
import { frame } from '../../src/frame.ts'
import { readings } from '../../src/frame-readings.ts'
import { offlineDriver, offlineStepper, virtualTimers } from '../../src/frame-offline.ts'
import { taps } from '../../src/frame-taps.ts'
import { libraries } from '../../src/libraries.ts'
import type { FrameLive, FrameState, Request } from '../../src/protocol.ts'

type Run = Extract<Request, { type: 'run' }>

let port: MessagePort | undefined
let next = 1
const waiting = new Map<number, (value: unknown) => void>()

/** The frame listens to the page once, and patches the audio classes of it: do it once per file. */
export async function connect(load?: (url: string) => Promise<unknown>) {
  frame(
    load ?? ((url) => import(/* @vite-ignore */ url)),
    libraries,
    mixOf,
    readings,
    taps,
    virtualTimers,
    offlineDriver,
    offlineStepper,
  )
  const channel = new MessageChannel()
  port = channel.port1
  port.addEventListener('message', ({ data }) => waiting.get(data.id)?.(data.value))
  port.start()
  const ready = new Promise((resolve) => waiting.set(0, resolve))
  window.dispatchEvent(
    new MessageEvent('message', { data: 'port', source: parent, ports: [channel.port2] }),
  )
  await ready
}

export function ask<T = unknown>(request: Request): Promise<T> {
  const id = next++
  return new Promise<T>((resolve) => {
    waiting.set(id, (value) => {
      waiting.delete(id)
      resolve(value as T)
    })
    // a port has no target origin, that is for windows
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    port!.postMessage({ id, request })
  })
}

/** The code of a document as the frame gets it, with the numbers of its places. */
export function traced(document: string) {
  let code = ''
  const files: Record<string, string> = {}
  for (const section of splitFiles(stripMeta(document))) {
    if (section.file === 'index.js') {
      const traced = trace(section)
      code = `__w.start();${traced.code}${traced.tail}`
    } else files[section.file] = section.source.trimEnd()
  }
  return { code, files }
}

export function run(document: string, options: Partial<Run> = {}) {
  const { code, files } = traced(document)
  return ask<FrameState>({
    type: 'run',
    code,
    files,
    libraryTweaks: false,
    warmup: true,
    meter: '',
    instrumentSites: [],
    sink: '',
    silent: false,
    mix: { muted: [], soloed: [], bypassed: [] },
    ...options,
  })
}

export const live = (scopes: Extract<Request, { type: 'live' }>['scopes'] = []) =>
  ask<FrameLive>({ type: 'live', scopes })
export const reset = () => ask({ type: 'reset' })
