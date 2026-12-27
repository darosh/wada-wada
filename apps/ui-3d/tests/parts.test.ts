import type { GraphEdge } from '@wada-wada/graph'
import { TIP_BOX } from '../src/nodes/tip.ts'
import { emptyGraph, type Graph } from '@wada-wada/graph'
import { expect, test } from 'vite-plus/test'
import { hudLines, type ViewState } from '../src/hud-text.ts'
import { labelOf, typeName } from '../src/labels.ts'
import type { Basis } from '../src/basis.ts'
import { LINK, NODE, PORT } from '../src/config.ts'
import { endsOf, linkEnd, placeOf, placeAt, portsOf, reachOf, type Port } from '../src/ports.ts'
import { edgesOf } from '../src/line.ts'
import { edge, node } from './graph.ts'

test('labels', () => {
  expect(
    ['OscillatorNode', 'BiquadFilterNode', 'AudioDestinationNode', 'Keyboard'].map(labelOf),
  ).toEqual(['OSC', 'FILT', 'OUT', 'KEYS'])
  expect(labelOf('FooBarBazNode')).toBe('FOOBA')
  // the nodes that a browser has, all different
  const types = [
    'AnalyserNode',
    'AudioBufferSourceNode',
    'AudioDestinationNode',
    'AudioWorkletNode',
    'BiquadFilterNode',
    'ChannelMergerNode',
    'ChannelSplitterNode',
    'ConstantSourceNode',
    'ConvolverNode',
    'DelayNode',
    'DynamicsCompressorNode',
    'GainNode',
    'IIRFilterNode',
    'MediaElementAudioSourceNode',
    'MediaStreamAudioDestinationNode',
    'MediaStreamAudioSourceNode',
    'OscillatorNode',
    'PannerNode',
    'ScriptProcessorNode',
    'StereoPannerNode',
    'WaveShaperNode',
  ]
  expect(new Set(types.map(labelOf)).size).toBe(types.length)
  expect(labelOf('XNode')).toBe('XX')
})

const centers = new Map([
  ['a', { x: -2, y: 0 }],
  ['b', { x: -2, y: 0 }],
  ['g', { x: 0, y: 0 }],
  ['out', { x: 2, y: 0 }],
])
const fixture: Graph = {
  nodes: [node('a'), node('b'), node('g'), node('out', 'AudioDestinationNode', 1, 0)],
  edges: [edge('a', 'g'), edge('b', 'g', 'gain'), edge('g', 'out'), edge('g', 'gone')],
}

test('ports face their peers and keep apart', () => {
  const ports = portsOf(fixture, centers).get('g')!
  expect(ports.map((p) => p.id).toSorted((a, b) => a.localeCompare(b))).toEqual([
    'in:0',
    'out:0',
    'param:gain',
  ])
  const angle = (id: string) => ports.find((p) => p.id === id)!.angle
  expect(Math.cos(angle('out:0'))).toBeCloseTo(1)
  expect(Math.abs(angle('in:0') - angle('param:gain'))).toBeGreaterThanOrEqual(0.35 - 1e-9)
  // both still face left
  expect(Math.cos(angle('in:0'))).toBeLessThan(-0.9)
  expect(Math.cos(angle('param:gain'))).toBeLessThan(-0.9)
})

const pair: Graph = { nodes: [node('a'), node('b')], edges: [edge('a', 'b')] }
const anglesOf = (
  b: { x: number; y: number },
  view?: Basis,
  graph = pair,
  more: [string, { x: number; y: number }][] = [],
) => portsOf(graph, new Map([['a', { x: 0, y: 0 }], ['b', b], ...more]), view)
const out = (b: { x: number; y: number }, view: Basis) =>
  anglesOf(b, view)
    .get('a')!
    .find((p) => p.id === 'out:0')!.angle

test('head on, the camera changes no angle', () => {
  expect(anglesOf({ x: 1, y: 1 }, { right: [1, 0, 0], up: [0, 1, 0] })).toEqual(
    anglesOf({ x: 1, y: 1 }),
  )
})

test('a tilted camera sees the direction to a peer foreshortened', () => {
  const view: Basis = { right: [1, 0, 0], up: [0, 0.5, 0.866] }
  const diagonal = Math.SQRT1_2
  expect(out({ x: 1, y: 1 }, view)).toBeCloseTo(Math.atan2(0.5 * diagonal, diagonal))
})

/** Looking along x, turned a little off it. */
const turned = (degrees: number): Basis => {
  const a = (degrees * Math.PI) / 180
  return { right: [Math.sin(a), 0, -Math.cos(a)], up: [0, 1, 0] }
}

test('looking along a link its points do not jitter', () => {
  expect(out({ x: 1, y: 0 }, turned(0))).toBeCloseTo(0)
  expect(Math.abs(out({ x: 1, y: 0 }, turned(0.5)) - out({ x: 1, y: 0 }, turned(0)))).toBeLessThan(
    0.05,
  )
  expect(Math.abs(out({ x: 1, y: 0 }, turned(-0.5)))).toBeLessThan(0.05)
})

test('two peers in the same direction on screen keep their points apart', () => {
  const graph: Graph = {
    nodes: [node('a'), node('b'), node('c')],
    edges: [edge('b', 'a'), edge('c', 'a', 'gain')],
  }
  const found = anglesOf({ x: 1, y: 0 }, { right: [1, 0, 0], up: [0, 0.5, 0.866] }, graph, [
    ['c', { x: 2, y: 0 }],
  ]).get('a')!
  const [one, two] = ['in:0', 'param:gain'].map((id) => found.find((p) => p.id === id)!.angle)
  expect(Math.abs(one! - two!)).toBeGreaterThanOrEqual(0.35 - 1e-9)
})

test('many ports share the rim evenly', () => {
  const g: Graph = {
    nodes: [node('a'), node('g')],
    edges: Array.from({ length: 24 }, (_, i) => edge('a', 'g', `p${i}`)),
  }
  const angles = portsOf(g, centers)
    .get('g')!
    .map((p) => (p.angle + 4 * Math.PI) % (2 * Math.PI))
    .toSorted((a, b) => a - b)
  const gaps = angles.map((a, i) => (angles[i + 1] ?? angles[0]! + 2 * Math.PI) - a)
  expect(Math.min(...gaps)).toBeCloseTo((2 * Math.PI) / angles.length)
})

test('an unlinked node shows default points', () => {
  expect(portsOf({ nodes: [node('g')], edges: [] }, centers).get('g')).toEqual([
    {
      id: 'in:0',
      kind: 'in',
      angle: Math.PI,
      connected: false,
      note: false,
      center: centers.get('g'),
    },
    { id: 'out:0', kind: 'out', angle: 0, connected: false, note: false, center: centers.get('g') },
  ])
})

test('the ports of an event node are note ports', () => {
  const keys = {
    ...node('k', 'Keyboard', 0, 1),
    event: { kind: 'keyboard' as const, pitch: 60, range: 12, thru: true },
  }
  const ports = portsOf({ nodes: [keys], edges: [] }, new Map([['k', { x: 0, y: 0 }]])).get('k')!
  expect(ports.map((p) => [p.id, p.note])).toEqual([
    ['in:0', true],
    ['out:0', true],
  ])
})

test('a composite has no outlet of its own while the nodes inside it are in sight', () => {
  const tone = { ...node('tone', 'PluckTone', 0, 1), members: ['osc', 'out'] }
  const inside = [node('osc'), node('out')]
  const centers = new Map([
    ['tone', { x: 0, y: 0 }],
    ['osc', { x: 2, y: 0 }],
    ['out', { x: 4, y: 0 }],
  ])
  const open = portsOf({ nodes: [tone, ...inside], edges: [edge('osc', 'out')] }, centers)
  expect(open.get('tone')).toEqual([])
  // folded, its members are not there, and its outlet is as that of any node
  const folded = portsOf({ nodes: [tone], edges: [] }, new Map([['tone', { x: 0, y: 0 }]]))
  expect(folded.get('tone')!.map((p) => p.id)).toEqual(['out:0'])
})

test('the ends of a link are ports', () => {
  expect(endsOf(edge('a', 'g'))).toEqual({ from: 'out:0', to: 'in:0' })
  expect(endsOf(edge('a', 'g', 'gain'))).toEqual({ from: 'out:0', to: 'param:gain' })
})

const empty: ViewState = {
  graph: emptyGraph(),
  selected: [],
  playing: false,
  errors: 0,
  document: 0,
}

test('the corner says the frame rate, when the hud is shown', () => {
  expect(hudLines(empty)).toEqual([])
  expect(hudLines(empty, 59)).toEqual(['59'])
  expect(hudLines({ ...empty, hud: false }, 59)).toEqual([])
})

const port = (kind: 'in' | 'out', angle: number): Port => ({
  id: `${kind}:0`,
  kind,
  angle,
  connected: true,
  center: { x: 1, y: 2 },
})

test('a cable ends on the ring of an input, not in its hole, and at the middle of an output', () => {
  const [x, y] = linkEnd(port('in', Math.PI))
  expect([x, y]).toEqual([expect.closeTo(1 - reachOf('in')), expect.closeTo(2)])
  expect(linkEnd(port('out', 0))).toEqual([1 + reachOf('out'), 2, 0])
})

test('the edges of triangles, each once', () => {
  // two triangles that share the edge 1-2
  expect([...edgesOf([0, 1, 2, 2, 1, 3])]).toEqual([0, 1, 1, 2, 2, 0, 1, 3, 3, 2])
})

test('an input of a parameter is a kind of its own', () => {
  const g: Graph = {
    nodes: [node('lfo'), node('amp')],
    edges: [edge('lfo', 'amp', 'gain'), edge('lfo', 'amp')],
  }
  const centers = new Map([
    ['lfo', { x: -2, y: 0 }],
    ['amp', { x: 0, y: 0 }],
  ])
  const ports = portsOf(g, centers).get('amp')!
  expect(ports.map((p) => [p.id, p.kind])).toEqual([
    ['in:0', 'in'],
    ['param:gain', 'param'],
    ['out:0', 'out'],
  ])
  // a cable stops at the base of the cone
  const param = ports[1]!
  expect(Math.hypot(...linkEnd(param))).toBeCloseTo(reachOf('param'))
})

test('a wide node has the ports of each side on the cell of that side', () => {
  const g: Graph = {
    nodes: [node('in'), node('keys', 'Keyboard'), node('out')],
    edges: [edge('in', 'keys'), edge('keys', 'out')],
  }
  const centers = new Map([
    ['in', { x: -3, y: 0 }],
    ['keys', { x: 0, y: 0 }],
    ['out', { x: 3, y: 0 }],
  ])
  const half = Math.sqrt(3) / 2
  const [one, two] = portsOf(g, centers).get('keys')!
  expect([one!.center.x, two!.center.x]).toEqual([expect.closeTo(-half), expect.closeTo(half)])
  expect(linkEnd(two!)[0]).toBeCloseTo(half + reachOf('out'))
})

test('connection points touch the rim of their node, and hold the thickest cable', () => {
  const thick = LINK.width / 2
  const inner = { in: PORT.ring, out: PORT.column, param: PORT.arrowLong / 2 }
  for (const kind of ['in', 'out', 'param'] as const) {
    const gap = placeOf(kind) - inner[kind] - NODE.radius
    expect(gap, kind).toBeLessThanOrEqual(0)
    expect(gap, kind).toBeGreaterThan(-0.01)
  }
  expect(PORT.depth).toBeGreaterThan(2.5 * thick)
  // a cable ends in the mass of each: of a ring between its hole and its edge
  const into = reachOf('in') - placeOf('in')
  expect(into).toBeGreaterThan(PORT.ring * PORT.hole)
  expect(Math.hypot(into, thick)).toBeLessThan(PORT.ring)
  expect(reachOf('out')).toBe(placeOf('out'))
  expect(PORT.column).toBeGreaterThan(1.5 * thick)
  // a triangle is half as wide in its middle as at its base
  expect(reachOf('param')).toBe(placeOf('param'))
  expect(PORT.arrowWide / 4).toBeGreaterThan(thick)
})

test('a type is written as words', () => {
  expect(
    [
      'AudioBufferSourceNode',
      'BiquadFilterNode',
      'GainNode',
      'Instrument',
      'AudioDestinationNode',
    ].map(typeName),
  ).toEqual(['Buffer Source', 'Biquad Filter', 'Gain', 'Instrument', 'Destination'])
})

const plain = (id: string, more: object = {}) => ({
  id,
  key: id,
  type: 'GainNode',
  inputs: 1,
  outputs: 1,
  instances: { created: 1, alive: 1, started: 0, ended: 0 },
  params: {},
  props: {},
  ...more,
})

test('the cable of a tip leaves it at its rectangle and comes in beside the input for sound', () => {
  const at = emptyGraph()
  const tip = plain('tip:a', { type: 'Tip', inputs: 0, outputs: 0, event: { kind: 'tip' } })
  const centers = new Map([
    ['tip:a', { x: 0, y: 0 }],
    ['g', { x: 0, y: -3 }],
  ])
  const cable: GraphEdge = { ...edge('tip:a', 'g'), kind: 'tip' }
  const ports = portsOf({ ...at, nodes: [tip, plain('g')], edges: [cable] }, centers)
  expect(ports.get('g')!.map((p) => p.id)).toEqual(['tip', 'in:0', 'out:0'])
  const [out] = ports.get('tip:a')!
  expect(out).toMatchObject({ id: 'out:0', tip: 'from', connected: true })
  // below the middle, just past the side of the rectangle
  expect(placeAt(out!)).toBeGreaterThan(TIP_BOX.height / 2)
  expect(placeAt(out!)).toBeLessThan(TIP_BOX.width / 2)
  // nothing connected: the port is there all the same, to take hold of
  const alone = portsOf({ ...at, nodes: [tip], edges: [] }, centers)
  expect(alone.get('tip:a')).toMatchObject([{ id: 'out:0', connected: false }])
})

const plugin = (id: string, midi: { in: boolean; out: boolean }) => ({
  ...node(id),
  wam: true,
  midi,
})

test('a plugin that takes and sends MIDI has ports for notes beside those for sound, a cable of notes uses them', () => {
  const notes: Graph = {
    nodes: [plugin('m', { in: true, out: true }), plugin('s', { in: true, out: false })],
    edges: [{ ...edge('m', 's'), kind: 'event', outPort: 'out:note', inPort: 'in:note' }],
  }
  const ports = portsOf(
    notes,
    new Map([
      ['m', { x: 0, y: 0 }],
      ['s', { x: 2, y: 0 }],
    ]),
  )
  const ids = (id: string) =>
    ports
      .get(id)!
      .map((p) => p.id)
      .toSorted()
  // both of sound stay, as nothing of sound is connected
  expect(ids('m')).toEqual(['in:0', 'in:note', 'out:0', 'out:note'])
  expect(ids('s')).toEqual(['in:0', 'in:note', 'out:0'])
  const note = (id: string, port: string) => ports.get(id)!.find((p) => p.id === port)!
  expect(note('m', 'out:note')).toMatchObject({ kind: 'out', note: true, connected: true })
  expect(note('s', 'in:note')).toMatchObject({ kind: 'in', note: true, connected: true })
  expect(note('m', 'out:0')).toMatchObject({ note: false, connected: false })
  expect(endsOf(notes.edges[0]!)).toEqual({ from: 'out:note', to: 'in:note' })
  // a plugin with no MIDI has none
  const plain = portsOf({ nodes: [node('a')], edges: [] }, new Map([['a', { x: 0, y: 0 }]]))
  expect(
    plain
      .get('a')!
      .map((p) => p.id)
      .toSorted(),
  ).toEqual(['in:0', 'out:0'])
})

test('a transport has a port for its clock, and what follows one has a port for it, whether or not a cable is there', () => {
  const song = {
    ...node('transport:song', 'Transport', 0, 0),
    event: { kind: 'transport' as const, name: 'song' },
  }
  const lead = node('clip:lead', 'Clip', 0, 0)
  const beat = node('beat', 'JigNode', 0, 0)
  const gain = node('gain', 'GainNode')
  const graph = { nodes: [song, lead, beat, gain], edges: [] }
  const centers = new Map(graph.nodes.map((n, i) => [n.id, { x: i * 3, y: 0 }]))
  const ports = portsOf(graph, centers)
  // it gives its clock, and takes that of another transport
  expect(ports.get('transport:song')!.map((p) => p.id)).toEqual(['out:clock', 'in:clock'])
  expect(ports.get('clip:lead')!.map((p) => p.id)).toContain('in:clock')
  expect(ports.get('beat')!.map((p) => p.id)).toContain('in:clock')
  expect(ports.get('gain')!.map((p) => p.id)).not.toContain('in:clock')
  // drawn as those of notes are
  expect(ports.get('transport:song')![0]).toMatchObject({ kind: 'out', note: true })
})
