// What the tests of the windows make their plugins of: ports and profiles that say only what is read of them.
import type { JigNode, JigPort, JigProfile } from '@wada-wada/plugins'

export const LV2 = 'http://lv2plug.in/ns/lv2core#'
export const U = 'http://lv2plug.in/ns/extensions/units#'
export const PROPS = 'http://lv2plug.in/ns/ext/port-props#'

export function port(symbol: string, over: Partial<JigPort> = {}): JigPort {
  return {
    symbol,
    name: symbol[0]!.toUpperCase() + symbol.slice(1),
    default: 0.5,
    min: 0,
    max: 1,
    index: 0,
    type: 'float',
    properties: [],
    scalePoints: [],
    ...over,
  }
}

export const mode = port('mode', {
  default: 0,
  max: 2,
  type: 'choice',
  properties: [`${LV2}enumeration`],
  scalePoints: [
    { label: 'Low', value: 0 },
    { label: 'Mid', value: 1 },
    { label: 'High', value: 2 },
  ],
})
export const bypass = port('bypass', {
  default: 0,
  type: 'boolean',
  properties: [`${LV2}toggled`],
  comment: 'Passes the sound as it is.',
})
export const gain = port('gain', {
  default: 0,
  min: -24,
  max: 6,
  unitIri: `${U}db`,
  comment: 'How loud.',
})
export const cutoff = port('cutoff', {
  default: 1000,
  min: 20,
  max: 20000,
  unitIri: `${U}hz`,
  properties: [`${PROPS}logarithmic`],
})

export function profile(over: Partial<JigProfile> = {}): JigProfile {
  return {
    iri: 'https://example.org/plugins/echo/',
    label: 'Echo',
    requires: [],
    audioInputs: 1,
    audioOutputs: 1,
    outputChannels: 2,
    renderQuantum: 128,
    processor: {
      location: 'https://example.org/plugins/echo/p.js',
      integrity: '',
      registeredName: 'echo',
    },
    assets: [],
    stateless: true,
    about: { roles: [], accepts: [], produces: [], cautions: [], latencyFrames: 0 },
    ports: [],
    ...over,
  }
}

/** A node that says what the windows read of one: a profile, its parameters, and the line to its host. */
export function node(
  p: JigProfile,
  files: Record<string, string> = {},
  values: Record<string, number> = {},
) {
  const sent: unknown[] = []
  const listeners = new Set<(payload: unknown) => void>()
  const parameters = new Map(
    p.ports.map((q) => [q.symbol, { value: values[q.symbol] ?? q.default }]),
  )
  const made = {
    profile: p,
    parameters,
    gui: {
      file: async (url: string) => {
        if (!(url in files)) throw new Error(`no file ${url}`)
        return new TextEncoder().encode(files[url])
      },
      where: (location: string) => location,
      toProcessor: (payload: unknown) => sent.push(payload),
      fromProcessor: (listener: (payload: unknown) => void) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
    },
  }
  return {
    node: made as unknown as JigNode,
    parameters,
    sent,
    say: (payload: unknown) => {
      for (const listener of listeners) listener(payload)
    },
    listening: () => listeners.size,
  }
}

/** What the root of a shadow tree holds, found by a selector. */
export const inside = <T extends Element = HTMLElement>(host: HTMLElement, selector: string) =>
  host.shadowRoot!.querySelector<T>(selector)!
export const insideAll = <T extends Element = HTMLElement>(host: HTMLElement, selector: string) => [
  ...host.shadowRoot!.querySelectorAll<T>(selector),
]
