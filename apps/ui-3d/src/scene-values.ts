// The values of nodes that are not in the code, as the graph tells them: what a tip says, which
// device a MIDI node has, which keys are held. Apart from the scene, which only keeps them.

import type { Graph, GraphNode } from '@wada-wada/graph'
import { CHANNELS } from './nodes/channels.ts'
import { MEMBERS } from './nodes/composite.ts'
import { DEFAULT as KEYBOARD } from './nodes/keyboard.ts'

type Values = Record<string, unknown>

/** What of a node the scene keeps, for the values of what is not in the code. */
export interface Kept {
  /** What the node showed before. */
  before: object | undefined
  /** The look of a clip while the code does not run. */
  idle: object | undefined
  running: boolean
  /** The keys that are held on it, and the notes that are sent to it. */
  down: number[] | undefined
  heard: number[] | undefined
  /** For a Parameter slider: the value of the parameter that it controls. */
  target?: number
}

/** The values of the keyboard, whose event may be missing: the defaults are its own. */
function keyboardValues(event: GraphNode['event'], { down, heard }: Kept) {
  const own = event?.kind === 'keyboard' ? event : undefined
  return {
    pitch: own ? own.pitch : KEYBOARD.pitch,
    range: own ? own.range : KEYBOARD.range,
    thru: own ? own.thru : true,
    down,
    monitored: heard,
  }
}

/** A clip or a transport: what it does is live, and the look while the code does not run is its own. */
function playerValues(
  event: Extract<GraphNode['event'], { kind: 'clip' | 'transport' }>,
  kept: Kept,
) {
  const { before, idle, running } = kept
  if (event.kind === 'clip') return { ...(running ? before : idle), autostart: event.autostart }
  if (running) return before ?? idle
  const [beats, unit] = event.signature ?? []
  return { ...idle, bpm: event.bpm, beats, unit }
}

/** The values of a node that is not in the code, from what the graph knows of it. */
export function eventValues(
  type: string,
  event: GraphNode['event'],
  kept: Kept,
): object | undefined {
  const { before, down, heard, target } = kept
  switch (event?.kind) {
    case 'clip':
    case 'transport':
      return playerValues(event, kept)
    case 'slider': {
      const { kind: _, value, ...rest } = event
      const was = (before as { value?: number } | undefined)?.value
      // a Variable slider has its number in the code, a Parameter slider what plays
      return { ...rest, value: event.variable ? value : event.to ? (target ?? was) : undefined }
    }
    case 'tip':
      return { text: event.text }
    case 'info':
      return { text: event.text || '…' }
    case 'midi':
    case 'midiOut':
      return { channel: event.channel, device: event.device, active: down }
    case 'monitor':
      return { log: (before as { log?: unknown } | undefined)?.log ?? [], mode: event.mode }
    case 'pad':
      return {
        pitch: event.pitch,
        thru: event.thru,
        held: down !== undefined,
        monitored: heard,
      }
  }
  return type === 'Keyboard' ? keyboardValues(event, kept) : undefined
}

/** The values of every node that has them, in the order that they are to be kept. */
export function eventReads(
  nodes: Graph['nodes'],
  before: (id: string) => object | undefined,
  read: (id: string, type: string, event: GraphNode['event']) => object | undefined,
) {
  const out: [string, object][] = []
  for (const { id, type, event, inputs, outputs, members } of nodes) {
    // a class of the code made of other nodes: how many
    if (members) out.push([id, { ...before(id), [MEMBERS]: members.length }])
    // the channels are in the constructor, and the graph knows how many
    if (type === 'ChannelSplitterNode')
      out.push([id, { numberOfOutputs: outputs ?? CHANNELS.fallback }])
    if (type === 'ChannelMergerNode')
      out.push([id, { numberOfInputs: inputs ?? CHANNELS.fallback }])
    const values = read(id, type, event)
    if (values) out.push([id, values])
  }
  return out
}

/**
 * The channel, device and mode of MIDI nodes, and whether a clip starts by itself, follow the
 * graph, except on a node that is held. Gives the new values of those that changed.
 */
export function midiRefreshes(
  nodes: Graph['nodes'],
  valuesOf: (id: string) => Values | undefined,
  holding: string | undefined,
) {
  const out: [string, Values][] = []
  for (const { id, event, shows } of nodes) {
    if (holding === id) continue
    const was = valuesOf(id)
    // an analyser of the code shows what its block says
    const next = shows ? changed(was, 'mode', shows) : refreshed(event, was)
    if (next) out.push([id, next])
  }
  return out
}

/** The values with one of them set, when there are values and it is not what is set. */
function changed(was: Values | undefined, key: string, value: unknown): Values | undefined {
  return was && was[key] !== value ? { ...was, [key]: value } : undefined
}

/** The values of a transport that does not run, with what its code says; none when they have it. */
function saidBy(
  was: Values,
  event: { bpm?: number; signature?: [number, number] },
): Values | undefined {
  const [beats, unit] = event.signature ?? []
  return was.bpm === event.bpm && was.beats === beats && was.unit === unit
    ? undefined
    : { ...was, bpm: event.bpm, beats, unit }
}

/** The values of a node that is not what its event says now, made so; none when they are. */
function refreshed(event: GraphNode['event'], was: Values | undefined): Values | undefined {
  // what the code said last: no rebuild, as the text comes many times a second
  switch (event?.kind) {
    case 'info': {
      const text = event.text || '…'
      return was && was.text !== text ? { text } : undefined
    }
    case 'clip':
      return changed(was, 'autostart', event.autostart)
    case 'transport':
      // while the code does not run the tempo and the signature are those that the code says
      return was?.state === 'off' ? saidBy(was, event) : undefined
    case 'midi':
    case 'midiOut':
      return was?.channel === event.channel && was.device === event.device
        ? undefined
        : { ...was, channel: event.channel, device: event.device }
    case 'monitor':
      return changed(was, 'mode', event.mode)
    case 'keyboard':
    case 'pad':
      return changed(was, 'thru', event.thru)
  }
}

/**
 * The ids that came back as another type than the last time they were seen, and not only than in
 * the graph before: a graph that lacks a node does not make it forgotten. Updates `types`.
 */
export function retyped(types: Map<string, string>, nodes: readonly GraphNode[]): string[] {
  const changed: string[] = []
  for (const { id, type } of nodes) {
    const was = types.get(id)
    if (was !== undefined && was !== type) changed.push(id)
    types.set(id, type)
  }
  return changed
}
