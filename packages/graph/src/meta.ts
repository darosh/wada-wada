// The comments at the end of a document that hold visual data, see
// FILE_FORMAT.md. `@wada` is what the document looks like, `@wada debug` only the
// places `nodes` of a former 2D debug view, which are kept and no longer used.
// In memory it is one `Meta`.
import type { Change } from './changes.ts'

export interface Position {
  x: number
  y: number
}

export interface MetaGroup {
  kind?: 'instrument' | 'effect'
  /** Node ids. */
  members: string[]
}

/** A keyboard of the graph. It is not in the code, so it is kept here. */
export interface MetaKeyboard {
  /** The instruments its keys play, functions of the code. */
  instruments?: string[]
  /** One instrument, as keyboards were first kept. Read, and not written. */
  instrument?: string
  /** The lowest key, as a MIDI number. Middle C, 60, when it is missing. */
  pitch?: number
  /** How many semitones it reaches up from the lowest key. 12, C to C, when it is missing. */
  range?: number
  /** Notes that other nodes send to it are passed on to what it plays. On when it is missing. */
  thru?: boolean
}

export const KEYBOARD_PITCH = 60
export const KEYBOARD_RANGE = 12
/** The most semitones of a keyboard, from its lowest key to its highest. */
export const KEYBOARD_SPAN = 48

/** The instruments that a keyboard plays. */
export const playedBy = (keyboard: MetaKeyboard): string[] =>
  keyboard.instruments ?? (keyboard.instrument ? [keyboard.instrument] : [])

/** A pad of the graph: one note, sent to the instruments it is connected to. */
export interface MetaPad {
  /** The instruments it plays, functions of the code. */
  instruments?: string[]
  /** The note it plays, as a MIDI number. Middle C, 60, when it is missing. */
  pitch?: number
  /** Notes that other nodes send to it are passed on to what it plays. On when it is missing. */
  thru?: boolean
}

export const PAD_PITCH = 60

/** A MIDI input of the graph: notes from the devices of the computer, sent to instruments. */
export interface MetaMidi {
  /** The instruments it plays, functions of the code. */
  instruments?: string[]
  /** Only this channel, 1 to 16. Every channel when it is missing. */
  channel?: number
  /** Only the device of this name. Every device when it is missing. */
  device?: string
}

/**
 * What a sequence (clip) of the code sends its notes to, besides the instruments in its
 * code: keyboards, pads, monitors and MIDI outputs, by their ids. By the variable of the clip,
 * or `#1`, `#2` for those without one, in the order of the code.
 */
export interface MetaClip {
  /** Ids of nodes of the block, as a sender of them has them in `instruments`. */
  instruments?: string[]
}

/** A MIDI output of the graph: notes of keyboards, pads and MIDI inputs, sent to a device. */
export interface MetaMidiOut {
  /** The channel the notes go out on, 1 to 16. 1 when it is missing. */
  channel?: number
  /** Only this device. Every device when it is missing. */
  device?: string
}

/** The channel of a MIDI output without one. */
export const MIDI_OUT_CHANNEL = 1

/** The node id that stands in the `instruments` of a sender for what it sends to. */
export const MIDI_OUT_PREFIX = 'midiout:'

/** A MIDI monitor of the graph: it shows the notes of the senders that are connected to it. */
export interface MetaMonitor {
  /** What it shows: the notes moving past, or the name of the chord that is held. `roll` when it is missing. */
  mode?: 'roll' | 'info'
}

/** What an analyser of the code shows. The view's own: it is not in the code. */
export interface MetaAnalyser {
  /** A `wave` of what it hears, or its `spectrum`. `wave` when it is missing. */
  mode?: 'wave' | 'spectrum'
}

/** The node id of a monitor, which a sender keeps in its `instruments` like that of a MIDI output. */
export const MONITOR_PREFIX = 'monitor:'

/** A plugin that sends MIDI, as a sender of the graph: the nodes that its notes are played on. */
export interface MetaJig {
  /** As `instruments` of a pad: instruments of the code by name, and nodes of the block by id. */
  instruments?: string[]
}

/**
 * The node id of a plugin that takes MIDI, which a sender keeps in its `instruments` like that of a MIDI output: the id
 * of its node follows.
 */
export const JIG_PREFIX = 'jig:'

/**
 * The node ids of a keyboard and of a pad, which a sender keeps in its `instruments` too: a
 * keyboard or pad that is sent notes shows them, and passes them on unless its `thru` is off.
 */
export const KEYBOARD_PREFIX = 'keyboard:'
export const PAD_PREFIX = 'pad:'

/** Whether an entry of `instruments` is a node of the block, and not an instrument of the code. */
export const isNodeEntry = (entry: string) =>
  entry.startsWith(MIDI_OUT_PREFIX) ||
  entry.startsWith(MONITOR_PREFIX) ||
  entry.startsWith(JIG_PREFIX) ||
  entry.startsWith(KEYBOARD_PREFIX) ||
  entry.startsWith(PAD_PREFIX)

/** The channels of MIDI. 0 is no channel: all of them. */
export const MIDI_CHANNELS = 16

/** A tip of the graph: a text on a node, for whoever reads the graph. It does nothing. */
export interface MetaTip {
  /** What it says, `TIP_TEXT` when it is missing. */
  text?: string
  /** The ids of the nodes that it is about: a cable to each, which carries nothing. */
  to?: string[]
}

export const TIP_TEXT = '!'

/** Whether a tip is about this node. */
export const tipsPointAt = (meta: Pick<Meta, 'tips'> | undefined, id: string) =>
  Object.values(meta?.tips ?? {}).some((tip) => tip.to?.includes(id))

/** Takes a node out of what tips are about. */
export function forgetTips(tips: Record<string, MetaTip>, id: string) {
  for (const [name, { to, ...rest }] of Object.entries(tips)) {
    if (!to?.includes(id)) continue
    const left = to.filter((other) => other !== id)
    tips[name] = left.length ? { ...rest, to: left } : rest
  }
}

/** An Info of the graph: what a tagged `console.info` says. Its text is not kept, only what it is about. */
export interface MetaInfo {
  /** The ids of the nodes that it is about: a cable to each, which carries nothing. */
  to?: string[]
}

/** Takes a node out of what infos are about. */
export function forgetInfos(infos: Record<string, MetaInfo>, id: string) {
  for (const [name, { to, ...rest }] of Object.entries(infos)) {
    if (!to?.includes(id)) continue
    const left = to.filter((other) => other !== id)
    infos[name] = left.length ? { ...rest, to: left } : rest
  }
}

/** A Parameter slider of the graph: it controls one parameter of a node. */
export interface MetaSlider {
  /** The id of the node, and the name of its parameter. */
  to?: string
  param?: string
  min?: number
  max?: number
  /** A hundredth of the range when it is missing. */
  step?: number
}

export const SLIDER_PREFIX = 'slider:'

/** The range and step of a slider: 0 to 1 for a range that is none. */
export function sliderRange({ min = 0, max = 1, step }: Omit<MetaSlider, 'to' | 'param'>) {
  if (!(min < max)) [min, max] = [0, 1]
  return { min, max, step: step !== undefined && step > 0 ? step : (max - min) / 100 }
}

/** Takes the target from the sliders that control this node. */
export function forgetSliders(sliders: Record<string, MetaSlider>, id: string) {
  for (const [name, { to, param: _, ...rest }] of Object.entries(sliders))
    if (to === id) sliders[name] = rest
}

export interface Meta {
  /** The places of a former 2D debug view, by node id. Kept, not used. */
  nodes?: Record<string, Position>
  /** In the 3D view, by node id: a cell as `[q, r]`. */
  cells?: Record<string, NodeCell>
  /** As `cells`, for the 3D view while the nodes made of others are collapsed: by node id. */
  collapsed?: Record<string, NodeCell>
  /** By name. */
  groups?: Record<string, MetaGroup>
  /** By name, the node is `keyboard:<name>`. */
  keyboards?: Record<string, MetaKeyboard>
  /** By name, the node is `pad:<name>`. */
  pads?: Record<string, MetaPad>
  /** By name, the node is `midi:<name>`. */
  midi?: Record<string, MetaMidi>
  /** By name, the node is `midiout:<name>`. A cable to it is its id in `instruments` of the sender. */
  midiOut?: Record<string, MetaMidiOut>
  /** By name, the node is `monitor:<name>`. A cable to it is its id in `instruments` of the sender. */
  monitors?: Record<string, MetaMonitor>
  /** By node id: how an analyser of the code shows what it hears. */
  analysers?: Record<string, MetaAnalyser>
  /** By the name of the clip in the code, the node is `clip:<name>`. Cables to nodes of the block. */
  clips?: Record<string, MetaClip>
  /** By name, the node is `tip:<name>`. */
  tips?: Record<string, MetaTip>
  /** By the id of the tag in the code, the node is `info:<id>`. */
  infos?: Record<string, MetaInfo>
  /** By name, the node is `slider:<name>`. */
  sliders?: Record<string, MetaSlider>
  /** By the id of a plugin that sends MIDI, which is a node of the code: what its notes go to. */
  jigs?: Record<string, MetaJig>
  /** Anything else is kept as it is. */
  [key: string]: unknown
}

export interface MetaBlock {
  /** Missing without a block, and when it is broken. */
  meta?: Meta
  /** Where the first block starts. The end of the document without one. */
  start: number
  /** Why the block is ignored. It must then not be written over. */
  error?: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function checkTips(tips: unknown) {
  if (
    !isRecord(tips) ||
    !Object.values(tips).every(
      (t) =>
        isRecord(t) &&
        (t.text === undefined || typeof t.text === 'string') &&
        (t.to === undefined || (Array.isArray(t.to) && t.to.every((id) => typeof id === 'string'))),
    )
  )
    throw new Error(`"tips" must give a text and nodes for each name`)
}

function checkInfos(infos: unknown) {
  if (
    !isRecord(infos) ||
    !Object.values(infos).every(
      (t) =>
        isRecord(t) &&
        (t.to === undefined || (Array.isArray(t.to) && t.to.every((id) => typeof id === 'string'))),
    )
  )
    throw new Error(`"infos" must give nodes for each id`)
}

function checkAnalysers(analysers: unknown) {
  if (
    !isRecord(analysers) ||
    !Object.values(analysers).every(
      (a) => isRecord(a) && (a.mode === undefined || a.mode === 'wave' || a.mode === 'spectrum'),
    )
  )
    throw new Error(`"analysers" must give a wave or spectrum mode for each node`)
}

function checkSliders(sliders: unknown) {
  if (
    !isRecord(sliders) ||
    !Object.values(sliders).every(
      (s) =>
        isRecord(s) &&
        ['to', 'param'].every((k) => s[k] === undefined || typeof s[k] === 'string') &&
        ['min', 'max', 'step'].every((k) => s[k] === undefined || Number.isFinite(s[k])),
    )
  )
    throw new Error(`"sliders" must give an object for each name`)
}

/** A cell of the honeycomb, `[q, r]`, and for a floor other than the first `[q, r, floor]`. */
export type NodeCell = [number, number] | [number, number, number]

function checkCells(name: string, cells: unknown) {
  if (
    !isRecord(cells) ||
    !Object.values(cells).every(
      (c) =>
        Array.isArray(c) &&
        (c.length === 2 || c.length === 3) &&
        c.every((n) => Number.isInteger(n)),
    )
  )
    throw new Error(
      `"${name}" must give two whole numbers for each name, and a third for a floor above or below the first`,
    )
}

/** A list of nodes that have one number and the instruments they play. */
function checkPlayers(name: string, list: unknown, number: 'pitch' | 'channel') {
  if (
    !isRecord(list) ||
    !Object.values(list).every(
      (p) =>
        isRecord(p) &&
        (p[number] === undefined || Number.isFinite(p[number])) &&
        (p.device === undefined || typeof p.device === 'string') &&
        (p.thru === undefined || typeof p.thru === 'boolean') &&
        (p.instruments === undefined ||
          (Array.isArray(p.instruments) && p.instruments.every((i) => typeof i === 'string'))),
    )
  )
    throw new Error(`"${name}" must give an object for each name`)
}

/** The lists of pads, MIDI inputs and outputs and monitors. */
function checkNodes({
  pads = {},
  midi = {},
  midiOut = {},
  monitors = {},
  clips = {},
}: Record<string, unknown>) {
  checkPlayers('clips', clips, 'pitch')
  checkPlayers('pads', pads, 'pitch')
  checkPlayers('midi', midi, 'channel')
  checkPlayers('midiOut', midiOut, 'channel')
  if (
    !isRecord(monitors) ||
    !Object.values(monitors).every(
      (m) => isRecord(m) && (m.mode === undefined || m.mode === 'roll' || m.mode === 'info'),
    )
  )
    throw new Error(`"monitors" must give an object for each name`)
}

function check(meta: unknown): asserts meta is Meta {
  if (!isRecord(meta)) throw new Error('it is not an object')
  // the version is implicit: 1, and not written
  if (meta.version !== undefined && meta.version !== 1)
    throw new Error(`unknown version ${JSON.stringify(meta.version)}`)
  const { nodes = {}, cells = {}, groups = {}, keyboards = {}, tips = {} } = meta
  const { collapsed = {} } = meta
  for (const [name, places] of [
    ['cells', cells],
    ['collapsed', collapsed],
  ] as const)
    checkCells(name, places)
  if (
    !isRecord(nodes) ||
    !Object.values(nodes).every((p) => isRecord(p) && Number.isFinite(p.x) && Number.isFinite(p.y))
  )
    throw new Error(`"nodes" must give an x and y for each name`)
  if (
    !isRecord(groups) ||
    !Object.values(groups).every((g) => isRecord(g) && Array.isArray(g.members))
  )
    throw new Error(`"groups" must list the members of each name`)
  if (
    !isRecord(keyboards) ||
    !Object.values(keyboards).every(
      (k) =>
        isRecord(k) &&
        (k.instrument === undefined || typeof k.instrument === 'string') &&
        (k.pitch === undefined || Number.isFinite(k.pitch)) &&
        (k.range === undefined || Number.isFinite(k.range)) &&
        (k.thru === undefined || typeof k.thru === 'boolean') &&
        (k.instruments === undefined ||
          (Array.isArray(k.instruments) && k.instruments.every((i) => typeof i === 'string'))),
    )
  )
    throw new Error(`"keyboards" must give an object for each name`)
  checkNodes(meta)
  checkTips(tips)
  checkInfos(meta.infos ?? {})
  checkSliders(meta.sliders ?? {})
  checkAnalysers(meta.analysers ?? {})
}

/** One `@wada` comment. */
interface Found {
  kind: 'main' | 'debug'
  start: number
  /** Where its text starts, and where its closing mark is, if it has one. */
  from: number
  close: number
}

const findBlocks = (document: string): Found[] =>
  [...document.matchAll(/^\/\*[ \t]*@wada(?:[ \t]+(debug))?\b/gm)].map((match) => ({
    kind: match[1] ? 'debug' : 'main',
    start: match.index,
    from: match.index + match[0].length,
    close: document.indexOf('*/', match.index + match[0].length),
  }))

/** The blocks that end the document, with only space between them. */
function endingBlocks(document: string, blocks: Found[]) {
  let next = document.length
  let first = blocks.length
  while (first > 0) {
    const { close } = blocks[first - 1]!
    if (close < 0 || document.slice(close + 2, next).trim()) break
    next = blocks[--first]!.start
  }
  return blocks.slice(first)
}

/** One `Meta` of what the blocks hold. */
function parse(document: string, blocks: Found[]): Meta {
  const read = (kind: Found['kind']): unknown => {
    const block = blocks.find((b) => b.kind === kind)
    return block && JSON.parse(document.slice(block.from, block.close))
  }
  const main = read('main') ?? {}
  const debug = read('debug')
  if (debug !== undefined && !isRecord(debug)) throw new Error('it is not an object')
  if (!isRecord(main)) throw new Error('it is not an object')
  const meta = { ...main, ...(debug?.nodes === undefined ? {} : { nodes: debug.nodes }) }
  check(meta)
  const { version: _, ...rest } = meta
  return rest
}

export function readMeta(document: string): MetaBlock {
  const all = findBlocks(document)
  if (!all.length) return { start: document.length }
  const blocks = endingBlocks(document, all)
  const kinds = new Set(blocks.map((b) => b.kind))
  // one of a kind left behind earlier would be lost to a new one
  const astray = all.slice(0, all.length - blocks.length).some((b) => !kinds.has(b.kind))
  if (!blocks.length || astray)
    return { start: document.length, error: 'the @wada block is not at the end of the file' }
  const { start } = blocks[0]!
  try {
    if (kinds.size < blocks.length) throw new Error('there are two of a kind')
    return { meta: parse(document, blocks), start }
  } catch (error) {
    return { start, error: `the @wada block is ignored: ${(error as Error).message}` }
  }
}

/** The document without its block. Positions in what is left do not move. */
export function stripMeta(document: string): string {
  return document.slice(0, readMeta(document).start)
}

const json = (value: unknown) => JSON.stringify(value).replaceAll('*/', '*\\/')

// one entry per line, and `*/` can't end the comment early
function format(name: string, content: Record<string, unknown>) {
  const lines = Object.entries(content)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => {
      const entries = isRecord(value) ? Object.entries(value) : []
      const body = entries.length
        ? `{\n${entries.map(([k, v]) => `    ${json(k)}: ${json(v)}`).join(',\n')}\n  }`
        : json(value)
      return `  ${json(key)}: ${body}`
    })
  return `/* ${name}\n{\n${lines.join(',\n')}\n}\n*/\n`
}

/** Replaces the blocks, or adds them. Throws when there is a broken one. */
export function writeMeta(document: string, meta: Meta): Change[] {
  const { start, error } = readMeta(document)
  if (error) throw new Error(error)
  const gap = start < document.length || !document ? '' : document.endsWith('\n') ? '\n' : '\n\n'
  const { nodes, ...main } = meta
  let insert = gap + format('@wada', main)
  if (nodes !== undefined) insert += format('@wada debug', { nodes })
  return [{ from: start, to: document.length, insert }]
}
