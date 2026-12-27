import { afterEach, beforeEach, describe, expect, test, vi } from 'vite-plus/test'
import { fetchVerified, loadJig } from '../src/jig.ts'
import { readProfile } from '../src/jig-profile.ts'

const BASE = 'https://example.org/plugins/echo/'
const PROCESSOR = new TextEncoder().encode('registerProcessor("echo", class {})')
const WASM = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])

async function digest(bytes: Uint8Array) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-384', bytes as BufferSource))
  return 'sha384-' + btoa(String.fromCharCode(...hash))
}

async function turtle(over: { processor?: string; requires?: string } = {}) {
  return `# GENERATED
@base <${BASE}> .
@prefix jig: <http://purl.org/stuff/jigdaw/> .
@prefix trn: <http://purl.org/stuff/transmissions/> .
@prefix lv2: <http://lv2plug.in/ns/lv2core#> .
@prefix units: <http://lv2plug.in/ns/extensions/units#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
<> a jig:WebPlugin , trn:PluginProfile ;
  rdfs:label "Echo" ; rdfs:comment "An \\"echo\\", for a test." ;
  ${over.requires ?? 'trn:requires jig:MidiEvents ;'}
  jig:audioInputs 1 ; jig:audioOutputs 1 ; jig:outputChannels 2 ; jig:renderQuantum 128 ;
  jig:module <#module> ; jig:processor <#processor> ;
  lv2:port <#mode> , <#time> .
<#module> a jig:Module ; jig:location <echo.wasm> ; jig:integrity "${await digest(WASM)}" .
<#processor> a jig:Processor ; jig:location <echo-processor.js> ; jig:registeredName "echo" ;
  jig:integrity "${over.processor ?? (await digest(PROCESSOR))}" .
<#time> a lv2:InputPort , lv2:ControlPort ; lv2:symbol "time" ; lv2:name "Time" ;
  lv2:default 375 ; lv2:minimum 1 ; lv2:maximum 4000 ; jig:paramIndex 1 ; units:unit units:ms .
<#mode> a lv2:InputPort ; lv2:symbol "mode" ; lv2:name "Mode" ; lv2:default 0 ; lv2:minimum 0 ; lv2:maximum 2 ;
  jig:paramIndex 0 ; lv2:scalePoint <#m0> , <#m1> , <#m2> .
<#m0> rdfs:label "Stereo" ; rdf:value 0 .
<#m1> rdfs:label "Ping-pong" ; rdf:value 1 .
<#m2> rdfs:label "Mono" ; rdf:value 2 .
`
}

test('a profile is read: files, shape, ports in their order, choices and units', async () => {
  const profile = readProfile(await turtle(), BASE)
  expect(profile.label).toBe('Echo')
  expect(profile.comment).toBe('An "echo", for a test.')
  expect(profile.requires).toEqual(['http://purl.org/stuff/jigdaw/MidiEvents'])
  expect(profile.processor).toMatchObject({
    registeredName: 'echo',
    location: BASE + 'echo-processor.js',
  })
  expect(profile.module?.location).toBe(BASE + 'echo.wasm')
  expect(profile.ports.map((p) => p.symbol)).toEqual(['mode', 'time'])
  expect(profile.ports[0]).toMatchObject({
    type: 'choice',
    choices: ['Stereo', 'Ping-pong', 'Mono'],
  })
  expect(profile.ports[1]).toMatchObject({
    type: 'float',
    default: 375,
    min: 1,
    max: 4000,
    units: 'ms',
  })
})

test('what is not a profile, or not read, is refused with a reason', () => {
  expect(() => readProfile('<a> <b> [ <c> <d> ] .', BASE)).toThrow(/blank node/)
  expect(() => readProfile('@prefix x: <http://x/> . <> a x:Y .', BASE)).toThrow(/no Jig profile/)
})

class FakePort {
  onmessage: ((event: { data: unknown }) => void) | null = null
  posted: { data: any; transfer?: unknown[] }[] = []
  postMessage(data: any, transfer?: unknown[]) {
    this.posted.push({ data, transfer })
    if (data.type === 'init') queueMicrotask(() => this.onmessage?.({ data: { type: 'ready' } }))
  }
}
class FakeParam {
  value: number
  constructor(value: number) {
    this.value = value
  }
}
class FakeWorkletNode {
  port = new FakePort()
  parameters = new Map<string, FakeParam>([
    ['mode', new FakeParam(0)],
    ['time', new FakeParam(375)],
  ])
  context: unknown
  name: string
  options: unknown
  constructor(context: unknown, name: string, options: unknown) {
    this.context = context
    this.name = name
    this.options = options
  }
}

let added: string[]
const context = () =>
  ({
    sampleRate: 48000,
    currentTime: 1,
    audioWorklet: { addModule: vi.fn(async (url: string) => void added.push(url)) },
  }) as unknown as BaseAudioContext

beforeEach(() => {
  added = []
  vi.stubGlobal('AudioWorkletNode', FakeWorkletNode)
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }),
  )
})
afterEach(() => vi.unstubAllGlobals())

function server(turtleText: string, calls: string[] = []) {
  const files: Record<string, Uint8Array | string> = {
    [BASE]: turtleText,
    [BASE + 'echo-processor.js']: PROCESSOR,
    [BASE + 'echo.wasm']: WASM,
  }
  return (async (url: string) => {
    calls.push(String(url))
    const body = files[String(url)]
    return body === undefined
      ? new Response('', { status: 404 })
      : new Response(body as BodyInit, { status: 200 })
  }) as unknown as typeof fetch
}

test('a plugin is loaded: registered once, told init with its bytes, then ready, with real params', async () => {
  const ctx = context()
  const fetcher = server(await turtle())
  const node = await loadJig(ctx, BASE, { fetch: fetcher, tempo: 90 })
  const second = await loadJig(ctx, BASE, { fetch: fetcher })
  expect(added).toHaveLength(1)
  const init = (node.port as unknown as FakePort).posted[0]!
  expect(init.data).toMatchObject({ type: 'init', sampleRate: 48000 })
  expect(new Uint8Array(init.data.module)).toEqual(WASM)
  expect(init.transfer).toContain(init.data.module)
  const transport = (node.port as unknown as FakePort).posted.at(-1)!.data
  expect(transport).toMatchObject({ type: 'transport', tempo: 90, beatsPerFrame: 90 / 60 / 48000 })
  expect(second).not.toBe(node)
})

test('nothing runs when a file is not what the profile says', async () => {
  const calls: string[] = []
  const bad = await turtle({ processor: 'sha384-AAAA' })
  await expect(loadJig(context(), BASE, { fetch: server(bad, calls) })).rejects.toThrow(
    /not what the profile says/,
  )
  expect(added).toEqual([])
})

test('what the plugin needs and is not here is refused before any code is fetched', async () => {
  const calls: string[] = []
  const needy = await turtle({ requires: 'trn:requires jig:SharedMemory ;' })
  await expect(loadJig(context(), BASE, { fetch: server(needy, calls) })).rejects.toThrow(
    /SharedMemory/,
  )
  expect(calls).toEqual([BASE])
})

test('a failed init is told with its phase', async () => {
  const fetcher = server(await turtle())
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const original = FakePort.prototype.postMessage
  FakePort.prototype.postMessage = function (this: FakePort, data: any) {
    if (data.type === 'init')
      queueMicrotask(() =>
        this.onmessage?.({
          data: { type: 'error', phase: 'instantiate', fatal: true, message: 'no export' },
        }),
      )
  }
  try {
    await expect(loadJig(context(), BASE, { fetch: fetcher })).rejects.toThrow(
      /instantiate: no export/,
    )
  } finally {
    FakePort.prototype.postMessage = original
  }
})

test('the parameters are told and asked as a module has them, held to their range', async () => {
  const node = await loadJig(context(), BASE, { fetch: server(await turtle()) })
  const info = await node.getParameterInfo()
  expect(info.mode).toMatchObject({ type: 'choice', choices: ['Stereo', 'Ping-pong', 'Mono'] })
  await node.setParameterValues({ time: { value: 99999 }, mode: { value: 1.4 } })
  expect(node.parameters.get('time')!.value).toBe(4000)
  expect(node.parameters.get('mode')!.value).toBe(1)
  expect((await node.getParameterValues(false, 'time')).time!.value).toBe(4000)
  expect(node.module.audioNode).toBe(node)
  expect(await node.getState()).toEqual({ values: { mode: 1, time: 4000 } })
})

test('a note is a MIDI message at the frame of its time, and release ends it', async () => {
  const node = await loadJig(context(), BASE, { fetch: server(await turtle()) })
  const port = node.port as unknown as FakePort
  const voice = node.note(2, 60.4, 0.5, 1)
  voice.release(3)
  voice.release(1)
  const events = port.posted.slice(-3).map((p) => p.data.events[0])
  expect(events[0]).toMatchObject({ frame: 96000 })
  expect([...events[0].bytes]).toEqual([0x91, 60, 64])
  expect(events[1].frame).toBe(144000)
  expect([...events[1].bytes]).toEqual([0x81, 60, 0])
  // never before its own note
  expect(events[2].frame).toBe(96000)
})

import { midiOf } from '../src/jig.ts'
import { decodeState, encodeState } from '../src/jig-state.ts'

const row = (frame: number, size: number, a: number, b = 0, c = 0) =>
  [frame, size * 2 ** 24 + a * 2 ** 16 + b * 2 ** 8 + c] as const

test('the MIDI that a processor sends is unpacked, and what is not a message is dropped (messaging.md 1.4)', () => {
  const rows = new Float64Array([
    ...row(48000, 3, 0x90, 60, 100),
    ...row(48100, 3, 0x80, 60, 0),
    ...row(48200, 2, 0xc0, 5),
    ...row(-1, 3, 0x90, 60, 100), // before the start
    ...row(1, 3, 0x40, 60, 100), // no status byte
    ...row(2, 3, 0x90, 200, 100), // a data byte with the top bit
    ...row(3, 4, 0x90, 60, 100), // not 1 to 3 bytes
    ...row(4, 2, 0x90, 60, 7), // bytes past the size
    ...row(Number.NaN, 3, 0x90, 60, 100),
  ])
  const events = midiOf({ count: 9, rows }, 48000)
  expect(events.map((e) => [e.time, [...e.bytes]])).toEqual([
    [1, [0x90, 60, 100]],
    [48100 / 48000, [0x80, 60, 0]],
    [48200 / 48000, [0xc0, 5]],
  ])
  // no more than `count`, and no more than the rows hold
  expect(midiOf({ count: 1, rows }, 48000)).toHaveLength(1)
  expect(midiOf({ count: 99, rows: new Float64Array(2) }, 48000)).toHaveLength(0)
  // the form that a processor may not use
  expect(midiOf({ events: [{ frame: 0, bytes: [0x90, 60, 100] }] }, 48000)).toEqual([])
})

test('the state of a processor is plain data that a document holds, and the bytes come back as they were', () => {
  const state = {
    sample: new Uint8Array([1, 2, 255]).buffer,
    state: new Uint8Array([9, 8]),
    n: 3,
    deep: [{ x: 'y' }],
  }
  const written = JSON.parse(JSON.stringify(encodeState(state)))
  expect(written).toEqual({
    sample: { $bytes: 'AQL/' },
    state: { $bytes: 'CQg=' },
    n: 3,
    deep: [{ x: 'y' }],
  })
  const back = decodeState(written) as { sample: ArrayBuffer; state: ArrayBuffer; n: number }
  expect([...new Uint8Array(back.sample)]).toEqual([1, 2, 255])
  expect([...new Uint8Array(back.state)]).toEqual([9, 8])
  expect(back.n).toBe(3)
  // a large state is no trouble
  const big = new Uint8Array(200_000).map((_, i) => i % 251)
  expect(new Uint8Array(decodeState(encodeState(big)) as ArrayBuffer)).toEqual(big)
})

describe('fetchVerified', () => {
  const answer = (() => new Response(new Uint8Array([1, 2, 3]))) as unknown as typeof fetch

  test('a page that is not a secure context has no way to check, and says so', async () => {
    vi.stubGlobal('crypto', {})
    try {
      await expect(
        fetchVerified(answer, 'https://x/a.wasm', 'sha256-AAAA', 'file'),
      ).rejects.toThrow(/not a secure context/)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  test('what has another hash is refused, and what has its own is given back', async () => {
    const bytes = new Uint8Array([1, 2, 3])
    const hash = btoa(
      String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))),
    )
    expect(await fetchVerified(answer, 'https://x/a', `sha256-${hash}`, 'file')).toEqual(bytes)
    await expect(fetchVerified(answer, 'https://x/a', 'sha256-AAAA', 'file')).rejects.toThrow(
      /differs/,
    )
  })
})
