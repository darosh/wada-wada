// Instruments, sequences and keyboards as nodes. They are read from the document, not
// observed: an instrument is a JSDoc declaration, a sequence is a top-level `play(…)`
// of `@wada-wada/runtime`, and a keyboard is in the metadata block. Their cables are
// `"event"` edges, from what sends notes to the instrument that plays them.
import { infosOf } from './infos.ts'
import { inlineTipsOf, type InlineTip } from './inline-tips.ts'
import { instrumentsOf, type Instrument } from './instruments.ts'
import {
  KEYBOARD_PITCH,
  JIG_PREFIX,
  KEYBOARD_RANGE,
  MIDI_OUT_CHANNEL,
  isNodeEntry,
  PAD_PITCH,
  TIP_TEXT,
  playedBy,
  readMeta,
  sliderRange,
} from './meta.ts'
import {
  isEventNode,
  type EventInfo,
  type Graph,
  type GraphEdge,
  type GraphNode,
  type SourceSite,
} from './model.ts'
import { parseProgram, type AnyNode, type Program } from './program.ts'
import { libraryOf } from '@wada-wada/runtime/specifiers'
import { variableSlidersOf } from './sliders.ts'
import { followSites, startSites } from './followers.ts'
import { transportId, transportsOf, type TransportSite } from './transports.ts'

export const instrumentId = (name: string) => `instrument:${name}`
export const keyboardId = (name: string) => `keyboard:${name}`
export const padId = (name: string) => `pad:${name}`
export const midiId = (name: string) => `midi:${name}`
export const midiOutId = (name: string) => `midiout:${name}`
export const monitorId = (name: string) => `monitor:${name}`
export const tipId = (name: string) => `tip:${name}`
export const infoId = (id: string) => `info:${id}`
export const sliderId = (name: string) => `slider:${name}`

/** One entry of the voices of a pattern: `{ kick: playKick }` or `{ playKick }`. */
export interface Voice {
  word: string
  /** The variable it names, which may not be an instrument. */
  name: string
  property: AnyNode
}

/** A top-level `play(pattern, voices, options)`. */
export interface ClipSite {
  id: string
  /** The variable that the clip is assigned to. */
  variable?: string
  /** The whole statement. */
  statement: AnyNode
  call: AnyNode
  /** What `ClipLive.name` will be. */
  name: string
  /** Only when it is a plain string. */
  pattern?: string
  /** `autostart` of the options: it starts by itself unless that is `false`. */
  autostart: boolean
  /** The voices argument, if there is one. */
  voices?: AnyNode
  /** Voices are `null`: it is not connected to any instrument. */
  none?: boolean
  /** The entries of an object of voices. `undefined` when it is not a plain object. */
  entries?: Voice[]
}

const stringOf = (node: AnyNode | undefined): string | undefined => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral' && !node.expressions.length)
    return node.quasis[0].value.cooked
}

/**
 * The pattern of a `play`: a string, or an array of strings, which are voices that play at
 * once and so are a pattern with commas. Anything computed is not read.
 */
const sourceOf = (node: AnyNode | undefined): string | undefined => {
  if (node?.type !== 'ArrayExpression') return stringOf(node)
  const voices = (node.elements as (AnyNode | null)[]).map((e) => (e ? stringOf(e) : undefined))
  if (!voices.length || voices.some((v) => v === undefined)) return undefined
  return voices.join(', ')
}

/** Names that stand for `play` in this program: local names, and namespaces to look in. */
function playNames(program: Program) {
  const named = new Set<string>()
  const spaces = new Set<string>()
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || libraryOf(statement.source.value) !== 'runtime')
      continue
    for (const specifier of statement.specifiers) {
      if (specifier.type === 'ImportNamespaceSpecifier') spaces.add(specifier.local.name)
      else if (specifier.imported?.name === 'play') named.add(specifier.local.name)
    }
  }
  return { named, spaces }
}

const keyOf = (property: AnyNode): string | undefined => {
  if (property.computed) return
  const { key } = property
  return key.type === 'Identifier'
    ? key.name
    : typeof key.value === 'string'
      ? key.value
      : undefined
}

/** The call of `play(…)`, or `const x = play(…)`, as a statement. */
function callOf(statement: AnyNode): { call: AnyNode; variable?: string } | undefined {
  if (statement.type === 'ExpressionStatement') return { call: statement.expression }
  if (statement.type !== 'VariableDeclaration' || statement.declarations.length !== 1) return
  const [{ id, init }] = statement.declarations
  return { call: init ?? undefined, variable: id.type === 'Identifier' ? id.name : undefined }
}

const isPlay = (call: AnyNode, { named, spaces }: ReturnType<typeof playNames>) => {
  const { callee } = call
  if (callee.type === 'Identifier') return named.has(callee.name)
  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    spaces.has(callee.object.name) &&
    callee.property.name === 'play'
  )
}

/** `{ name: 'bass' }` of the options of `play`, if it has one. */
function nameOf(options: AnyNode | undefined): string | undefined {
  if (options?.type !== 'ObjectExpression') return
  let name: string | undefined
  for (const property of options.properties as AnyNode[]) {
    const text = property.type === 'Property' ? stringOf(property.value) : undefined
    if (keyOf(property) === 'name' && text !== undefined) name = text
  }
  return name
}

/** Whether the options of `play` leave `autostart` on, which it is unless it is `false`. */
function autostartOf(options: AnyNode | undefined): boolean {
  if (options?.type !== 'ObjectExpression') return true
  let on = true
  for (const property of options.properties as AnyNode[])
    if (property.type === 'Property' && keyOf(property) === 'autostart')
      on = !(property.value.type === 'Literal' && property.value.value === false)
  return on
}

/** `{ c: playC, d: playD }`; undefined when it is anything else. */
function entriesOf(voices: AnyNode | undefined): Voice[] | undefined {
  if (voices?.type !== 'ObjectExpression') return
  const entries: Voice[] = []
  for (const property of voices.properties as AnyNode[]) {
    const word = property.type === 'Property' ? keyOf(property) : undefined
    if (word === undefined) return
    // a word with no instrument yet is a rest: there is nothing to connect
    const empty =
      (property.value.type === 'Literal' && property.value.value === null) ||
      (property.value.type === 'Identifier' && property.value.name === 'undefined')
    if (empty) continue
    if (property.value.type !== 'Identifier') return
    entries.push({ word, name: property.value.name, property })
  }
  return entries
}

/** The sequences of the top level, in the order of the code. */
export function clipSites(program: Program): ClipSite[] {
  const names = playNames(program)
  if (!names.named.size && !names.spaces.size) return []
  const found: ClipSite[] = []
  let unnamed = 0
  for (const statement of program.body) {
    const parts = callOf(statement)
    if (parts?.call?.type !== 'CallExpression' || !isPlay(parts.call, names)) continue
    const { call, variable } = parts
    const [source, voices, options] = call.arguments as (AnyNode | undefined)[]
    const pattern = sourceOf(source)
    found.push({
      id: variable ? `clip:${variable}` : `clip:#${++unnamed}`,
      variable,
      statement,
      call,
      name: nameOf(options) ?? pattern ?? '',
      pattern,
      autostart: autostartOf(options),
      voices,
      none: voices?.type === 'Literal' && voices.value === null,
      entries: entriesOf(voices),
    })
  }
  return found
}

const lineOf = (document: string, position: number) =>
  document.slice(0, position).split('\n').length

const site = (
  document: string,
  start: number,
  end: number,
  kind: SourceSite['kind'],
  variable?: string,
): SourceSite => ({
  file: 'index.js',
  start,
  end,
  line: lineOf(document, start),
  kind,
  variable,
  literals: [],
})

const blank = { created: 0, alive: 0, started: 0, ended: 0 }

const target = (instruments: Instrument[], name: string) => instruments.find((i) => i.name === name)

const make = (id: string, type: string, inputs: number, outputs: number): GraphNode => ({
  id,
  key: id,
  type,
  inputs,
  outputs,
  instances: blank,
  params: {},
  props: {},
})

type MetaList = 'keyboards' | 'pads' | 'midi' | 'midiOut' | 'monitors' | 'sliders'

type Sender = {
  id: string
  type: string
  event: EventInfo
  played: string[]
  /** The list of the block it is in, and its name there. */
  entry: { list: MetaList; name: string }
}

/** The keyboards, pads and MIDI inputs of the metadata block. */
function metaSenders(meta: ReturnType<typeof readMeta>['meta']): Sender[] {
  const keyboards = Object.entries(meta?.keyboards ?? {}).map(([name, keyboard]): Sender => {
    const event: EventInfo = {
      kind: 'keyboard',
      pitch: keyboard.pitch ?? KEYBOARD_PITCH,
      range: keyboard.range ?? KEYBOARD_RANGE,
      thru: keyboard.thru ?? true,
    }
    return {
      id: keyboardId(name),
      type: 'Keyboard',
      event,
      played: playedBy(keyboard),
      entry: { list: 'keyboards', name },
    }
  })
  const pads = Object.entries(meta?.pads ?? {}).map(([name, pad]): Sender => ({
    id: padId(name),
    type: 'Pad',
    event: { kind: 'pad', pitch: pad.pitch ?? PAD_PITCH, thru: pad.thru ?? true },
    played: pad.instruments ?? [],
    entry: { list: 'pads', name },
  }))
  const midi = Object.entries(meta?.midi ?? {}).map(([name, input]): Sender => ({
    id: midiId(name),
    type: 'MidiIn',
    event: { kind: 'midi', channel: input.channel ?? 0, device: input.device ?? '' },
    played: input.instruments ?? [],
    entry: { list: 'midi', name },
  }))
  return [...keyboards, ...pads, ...midi]
}

/**
 * Where the entry of a keyboard or pad is in the block: from its name to the end of its
 * value, on the one line that it has. Nothing when it is not written there.
 */
function metaEntry(
  document: string,
  list: MetaList,
  name: string,
): { start: number; end: number } | undefined {
  const { meta, start } = readMeta(document)
  if (!meta?.[list]?.[name]) return
  const block = document.slice(start)
  const from = block.indexOf(`"${list}"`)
  const entry = block.indexOf(`\n    ${JSON.stringify(name)}:`, from)
  if (from < 0 || entry < 0) return
  const lineEnd = block.indexOf('\n', entry + 1)
  const line = block.slice(entry + 1, lineEnd < 0 ? undefined : lineEnd).replace(/,?\s*$/, '')
  return {
    start: start + entry + 1 + line.length - line.trimStart().length,
    end: start + entry + 1 + line.length,
  }
}

/**
 * Where the text of a tip is in the document: its string, with the quotes. Nothing
 * when it is not written there, such as a tip without `text`.
 */
function tipText(document: string, name: string): { start: number; end: number } | undefined {
  const { meta, start } = readMeta(document)
  if (!meta?.tips?.[name] || meta.tips[name]!.text === undefined) return
  const block = document.slice(start)
  const tips = block.indexOf('"tips"')
  const entry = block.indexOf(`\n    ${JSON.stringify(name)}:`, tips)
  if (tips < 0 || entry < 0) return
  const line = block.slice(entry + 1, block.indexOf('\n', entry + 1))
  const found = /"text"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(line)
  if (!found) return
  const from = start + entry + 1 + found.index + found[0].length - found[1]!.length
  return { start: from, end: from + found[1]!.length }
}

/**
 * The tips of a document: only a text of the metadata block, so they are found without
 * running or parsing the code.
 */
export function tipsOf(document: string): GraphNode[] {
  const written = Object.entries(readMeta(document).meta?.tips ?? {}).map(([name, tip]) => {
    const at = tipText(document, name)
    return {
      ...make(tipId(name), 'Tip', 0, 0),
      ...(at ? { source: site(document, at.start, at.end, 'declare') } : {}),
      event: { kind: 'tip', text: tip.text ?? TIP_TEXT },
    } as GraphNode
  })
  const inline = inlineTipsOf(document).map((tip): GraphNode => ({
    ...make(tipId(tip.name), 'Tip', 0, 0),
    source: site(document, tip.textStart, tip.textEnd, 'declare'),
    event: { kind: 'tip', text: tip.text || TIP_TEXT },
  }))
  return [...written, ...inline]
}

/**
 * The nodes that an inline tip is about: all the instances of the class below it, or else the
 * first node of the statement below it, or else the next node.
 */
function aboutInline(tip: InlineTip, nodes: readonly GraphNode[]): GraphNode[] {
  if (tip.className) return nodes.filter((n) => n.type === tip.className)
  const code = nodes
    .filter((n) => n.type !== 'Tip' && n.type !== 'Info' && n.source?.file === 'index.js')
    .toSorted((a, b) => a.source!.start - b.source!.start)
  const { below } = tip
  const first =
    code.find((n) => below && n.source!.start >= below.start && n.source!.start < below.end) ??
    code.find((n) => n.source!.start >= tip.end)
  return first ? [first] : []
}

/**
 * The infos of a document: one node for each id of a tagged `console.info`. `says` is what
 * each said last, which the running code knows and the document does not.
 */
export function infoNodes(document: string, says: Readonly<Record<string, string>> = {}) {
  const nodes = new Map<string, GraphNode>()
  for (const call of infosOf(document))
    if (!nodes.has(call.id))
      nodes.set(call.id, {
        ...make(infoId(call.id), 'Info', 0, 0),
        source: site(document, call.start, call.end, 'declare'),
        event: { kind: 'info', text: says[call.id] ?? '' },
      })
  return [...nodes.values()]
}

/** The cables of infos to what they are about: of the infos and the nodes that there are. */
function infoCables(document: string, nodes: readonly GraphNode[]): GraphEdge[] {
  const ids = new Set(nodes.map((n) => n.id))
  const infos = new Set(nodes.filter((n) => n.type === 'Info').map((n) => n.id))
  return Object.entries(readMeta(document).meta?.infos ?? {}).flatMap(([name, { to = [] }]) =>
    [...new Set(to)]
      .filter((id) => infos.has(infoId(name)) && ids.has(id) && id !== infoId(name))
      .map((id): GraphEdge => ({
        id: `${infoId(name)}>${id}`,
        from: infoId(name),
        to: id,
        kind: 'tip',
        output: 0,
        input: 0,
        sources: [],
        live: 0,
        total: 0,
      })),
  )
}

/** The cable of a tip to a node that it is about. */
const tipCable = (name: string, id: string): GraphEdge => ({
  id: `${tipId(name)}>${id}`,
  from: tipId(name),
  to: id,
  kind: 'tip',
  output: 0,
  input: 0,
  sources: [],
  live: 0,
  total: 0,
})

/** The cables of tips to what they are about: of the tips and the nodes that there are. */
function tipCables(document: string, nodes: readonly GraphNode[]): GraphEdge[] {
  const ids = new Set(nodes.map((n) => n.id))
  const tips = new Set(nodes.filter((n) => n.type === 'Tip').map((n) => n.id))
  const written = Object.entries(readMeta(document).meta?.tips ?? {}).flatMap(
    ([name, { to = [] }]) =>
      [...new Set(to)]
        .filter((id) => tips.has(tipId(name)) && ids.has(id) && id !== tipId(name))
        .map((id) => tipCable(name, id)),
  )
  const inline = inlineTipsOf(document).flatMap((tip) => {
    return aboutInline(tip, nodes).map((about) => tipCable(tip.name, about.id))
  })
  return [...written, ...inline]
}

/** The Variable sliders of the code. */
function variableNodes(document: string): GraphNode[] {
  return variableSlidersOf(document).map(({ name, min, max, step, value, statement }) => ({
    ...make(sliderId(name), 'Slider', 0, 0),
    source: site(document, statement.start, statement.end, 'declare', name),
    event: { kind: 'slider', min, max, step, value, variable: name },
  }))
}

/** The Parameter sliders of the metadata block, but those named as a Variable slider is. */
function sliderNodes(document: string, taken: ReadonlySet<string>): GraphNode[] {
  const entries = Object.entries(readMeta(document).meta?.sliders ?? {})
  return entries
    .filter(([name]) => !taken.has(sliderId(name)))
    .map(([name, slider]) => {
      const at = metaEntry(document, 'sliders', name)
      const { to, param } = slider
      return {
        ...make(sliderId(name), 'Slider', 0, 1),
        ...(at ? { source: site(document, at.start, at.end, 'declare') } : {}),
        event: { kind: 'slider', ...sliderRange(slider), to, param },
      }
    })
}

/** The cables of Parameter sliders to the parameters that they control. */
function sliderCables(document: string, nodes: readonly GraphNode[]): GraphEdge[] {
  const ids = new Set(nodes.map((n) => n.id))
  return Object.entries(readMeta(document).meta?.sliders ?? {}).flatMap(
    ([name, { to, param }]): GraphEdge[] => {
      if (!to || !param || !ids.has(to) || !ids.has(sliderId(name))) return []
      return [
        {
          id: `${sliderId(name)}>${to}.${param}`,
          from: sliderId(name),
          to,
          kind: 'control',
          param,
          output: 0,
          input: 0,
          sources: [],
          live: 0,
          total: 0,
        },
      ]
    },
  )
}

/** These cables, with those of the tips and sliders as the document has them now. */
export const withTipCables = (
  document: string,
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
) => [
  ...edges.filter((e) => e.kind !== 'tip' && e.kind !== 'control'),
  ...tipCables(document, nodes),
  ...infoCables(document, nodes),
  ...sliderCables(document, nodes),
]

/** The MIDI outputs of the metadata block. */
function midiOutNodes(document: string): GraphNode[] {
  return Object.entries(readMeta(document).meta?.midiOut ?? {}).map(([name, out]) => {
    const at = metaEntry(document, 'midiOut', name)
    return {
      ...make(midiOutId(name), 'MidiOut', 1, 0),
      ...(at ? { source: site(document, at.start, at.end, 'declare') } : {}),
      event: {
        kind: 'midiOut',
        channel: out.channel ?? MIDI_OUT_CHANNEL,
        device: out.device ?? '',
      },
    }
  })
}

/** The MIDI monitors of the metadata block. */
function monitorNodes(document: string): GraphNode[] {
  return Object.entries(readMeta(document).meta?.monitors ?? {}).map(([name, monitor]) => {
    const at = metaEntry(document, 'monitors', name)
    return {
      ...make(monitorId(name), 'MidiMonitor', 1, 0),
      ...(at ? { source: site(document, at.start, at.end, 'declare') } : {}),
      event: { kind: 'monitor', mode: monitor.mode ?? 'roll' },
    }
  })
}

/**
 * The cables of sequences to the nodes of the block: they are in the block, as the sound of
 * a sequence is in the code.
 */
function clipCables(
  meta: ReturnType<typeof readMeta>['meta'],
  nodes: GraphNode[],
  outs: ReadonlySet<string>,
  cable: (from: string, to: string, ports?: Ports) => void,
): void {
  const ids = new Set(nodes.map((n) => n.id))
  for (const [name, { instruments = [] }] of Object.entries(meta?.clips ?? {}))
    if (ids.has(`clip:${name}`))
      for (const to of instruments) {
        if (to.startsWith(JIG_PREFIX)) cable(`clip:${name}`, to.slice(JIG_PREFIX.length), TO_NOTES)
        else if (isNodeEntry(to) && outs.has(to)) cable(`clip:${name}`, to)
      }
}

/** The ports of a cable that goes to or from the port for notes of a plugin. */
type Ports = Pick<GraphEdge, 'outPort' | 'inPort'>
const TO_NOTES: Ports = { inPort: 'in:note' }
const FROM_NOTES: Ports = { outPort: 'out:note' }

/** Keyboards and pads show and pass on the notes that other nodes send them. */
const takesNotes = (type: string) => type === 'Keyboard' || type === 'Pad'

/** The node of a keyboard, a pad or a MIDI input. */
function senderNode(document: string, { id, type, event, entry }: Sender): GraphNode {
  const at = metaEntry(document, entry.list, entry.name)
  return {
    ...make(id, type, takesNotes(type) ? 1 : 0, 1),
    ...(at ? { source: site(document, at.start, at.end, 'declare') } : {}),
    event,
  }
}

/** The node of a transport: it takes and gives nothing yet, and shows the state of the live one. */
const transportNode = (document: string, t: TransportSite): GraphNode => ({
  ...make(transportId(t.name), 'Transport', 0, 0),
  source: site(document, t.start, t.end, 'declare', t.name),
  event: { kind: 'transport', name: t.name, bpm: t.bpm, signature: t.signature },
})

type Cable = (from: string, to: string, sources: SourceSite[], ports?: Ports) => void

/** The nodes of the clips that `play()` makes, and the cables from each to the instruments that it plays. */
function clipNodes(
  document: string,
  program: Program,
  instruments: ReturnType<typeof instrumentsOf>,
  nodes: GraphNode[],
  cable: Cable,
) {
  for (const clip of clipSites(program)) {
    const { start, end } = clip.call
    nodes.push({
      ...make(clip.id, 'Clip', 0, 1),
      source: site(document, start, end, 'call', clip.variable),
      event: {
        kind: 'clip',
        name: clip.name,
        pattern: clip.pattern,
        autostart: clip.autostart,
      },
    })
    // `play(pattern, playPiano)` plays one instrument for all notes
    if (clip.voices?.type === 'Identifier') {
      const found = target(instruments, clip.voices.name)
      if (found)
        cable(clip.id, instrumentId(found.name), [
          site(document, clip.voices.start, clip.voices.end, 'call'),
        ])
    }
    for (const { name, property } of clip.entries ?? []) {
      const found = target(instruments, name)
      if (found)
        cable(clip.id, instrumentId(found.name), [
          site(document, property.start, property.end, 'call'),
        ])
    }
  }
}

/** What a plugin that sends MIDI plays, which the block says by the id of the plugin. */
function pluginCables(
  jigs: NonNullable<ReturnType<typeof readMeta>['meta']>['jigs'] & object,
  instruments: ReturnType<typeof instrumentsOf>,
  outs: Set<string>,
  cable: Cable,
) {
  for (const [id, { instruments: played = [] }] of Object.entries(jigs))
    for (const to of played)
      if (instruments.some((i) => i.name === to)) cable(id, instrumentId(to), [], FROM_NOTES)
      else if (to.startsWith(JIG_PREFIX)) continue
      else if (isNodeEntry(to) && outs.has(to)) cable(id, to, [], FROM_NOTES)
}

const CLOCK: Ports = { outPort: 'out:clock', inPort: 'in:clock' }

/** The cable from a transport to what follows it: the option `transport` of the call that makes the follower. */
function clockCables(document: string, program: Program, nodes: GraphNode[], cable: Cable) {
  const known = new Set(nodes.map((n) => n.id))
  for (const { node, transport, property } of followSites(program)) {
    if (!transport || !known.has(transport)) continue
    cable(transport, node, [site(document, property!.start, property!.end, 'call')], CLOCK)
  }
  // a transport that starts with another one: `b.startWith(a)`
  for (const { from, to, statement } of startSites(program)) {
    if (!known.has(from) || !known.has(to)) continue
    cable(from, to, [site(document, statement.start, statement.end, 'call')], CLOCK)
  }
}

/** Nodes and cables of instruments, sequences and keyboards of a document. */
export function eventsOf(document: string): Pick<Graph, 'nodes' | 'edges'> {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const instruments = instrumentsOf(document)
  const cable = (from: string, to: string, sources: SourceSite[], ports: Ports = {}): void => {
    const id = `${from}>${to}`
    const known = edges.find((e) => e.id === id)
    if (known) known.sources.push(...sources)
    else
      edges.push({
        id,
        from,
        to,
        kind: 'event',
        ...ports,
        output: 0,
        input: 0,
        sources,
        live: 0,
        total: 0,
      })
  }

  for (const instrument of instruments)
    nodes.push({
      ...make(instrumentId(instrument.name), 'Instrument', 1, 0),
      source: site(document, instrument.start, instrument.end, 'declare', instrument.name),
      event: {
        kind: 'instrument',
        name: instrument.name,
        pitch: instrument.pitch,
        gate: instrument.gate,
        description: instrument.description,
      },
    })

  let program: Program | undefined
  try {
    program = parseProgram(document)
  } catch {
    // code that can't be parsed has no graph either
  }
  if (program) clipNodes(document, program, instruments, nodes, cable)
  for (const t of transportsOf(document)) nodes.push(transportNode(document, t))
  if (program) clockCables(document, program, nodes, cable)

  // what only the metadata block has, and sends notes to instruments
  const outs = new Set<string>()
  for (const node of [...midiOutNodes(document), ...monitorNodes(document)]) {
    outs.add(node.id)
    nodes.push(node)
  }
  const senders = metaSenders(readMeta(document).meta)
  // a keyboard and a pad take notes too, and show them
  for (const { id, type } of senders) if (takesNotes(type)) outs.add(id)
  for (const sender of senders) {
    nodes.push(senderNode(document, sender))
    // a MIDI output is in the list by its id, an instrument by its name
    for (const instrument of sender.played)
      if (instruments.some((i) => i.name === instrument))
        cable(sender.id, instrumentId(instrument), [])
      else if (instrument.startsWith(JIG_PREFIX))
        // a plugin is a node of the code: the graph of the run has it
        cable(sender.id, instrument.slice(JIG_PREFIX.length), [], TO_NOTES)
      else if (isNodeEntry(instrument) && instrument !== sender.id && outs.has(instrument))
        cable(sender.id, instrument, [])
  }
  pluginCables(readMeta(document).meta?.jigs ?? {}, instruments, outs, cable)
  clipCables(readMeta(document).meta, nodes, outs, (from, to, ports) => cable(from, to, [], ports))
  const variables = variableNodes(document)
  const taken = new Set(variables.map((n) => n.id))
  nodes.push(
    ...tipsOf(document),
    ...infoNodes(document),
    ...variables,
    ...sliderNodes(document, taken),
  )
  return { nodes, edges }
}

/** The graph with the nodes and cables of `eventsOf(document)`, in place of any it has. */
export function withEvents(graph: Graph, document: string): Graph {
  const events = eventsOf(document)
  const ids = new Set(graph.nodes.filter(isEventNode).map((n) => n.id))
  const analysers = readMeta(document).meta?.analysers ?? {}
  const nodes = [
    ...graph.nodes
      .filter((n) => !ids.has(n.id))
      .map((n) =>
        n.type === 'AnalyserNode' ? { ...n, shows: analysers[n.id]?.mode ?? 'wave' } : n,
      ),
    ...events.nodes,
  ]
  const known = new Set(nodes.map((n) => n.id))
  return {
    nodes,
    // a tip can be about a node of the code, so its cables need them all
    edges: withTipCables(document, nodes, [
      // cables of notes between plugins are those that the run found (`connectMidi`), not the block's
      ...graph.edges.filter((e) => e.kind !== 'event' || e.outPort),
      // those of the block that are to or from a plugin need it to be there
      ...events.edges.filter((e) => known.has(e.from) && known.has(e.to)),
    ]),
  }
}
