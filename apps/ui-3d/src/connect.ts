// What a node can be wired to: its parameters, and which links fit.
import type { GraphNode } from '@wada-wada/graph'
import { saysKind } from './nodes/tip.ts'
import { CLOCK_IN, CLOCK_OUT, followsClock, NOTE_IN, NOTE_OUT } from './ports.ts'

/** The parameters of a node, which a signal can modulate. */
export const paramsOf = (node: GraphNode, known: readonly string[] = []): string[] =>
  node.event ? [] : [...new Set([...known, ...Object.keys(node.params)])]

/** Notes go from a keyboard or a sequence to what plays or shows them, not from one end to another. */
function notesFit(from: NonNullable<GraphNode['event']>, to: GraphNode, kind: 'in' | 'param') {
  const [sends, takes] = [from.kind, to.event?.kind]
  const takesNotes =
    takes === 'midiOut' || takes === 'monitor' || takes === 'keyboard' || takes === 'pad'
  const sinks = sends === 'instrument' || sends === 'midiOut' || sends === 'monitor'
  if (takesNotes) return kind === 'in' && !sinks
  return takes === 'instrument' && kind === 'in' && !sinks
}

/** What takes notes, besides the instrument: a MIDI output, a monitor, a keyboard or a pad. */
const showsNotes = (node: GraphNode) =>
  ['midiOut', 'monitor', 'keyboard', 'pad', 'instrument'].includes(node.event?.kind ?? '')

/**
 * Notes, from the port for notes of a plugin or from what sends them, to a plugin or to what takes them. `undefined` when
 * the cable is not of notes: sound has its own rules.
 */
function notesBetween(
  from: GraphNode,
  to: GraphNode,
  kind: 'in' | 'param',
  ports: { from?: string; to?: string },
): boolean | undefined {
  const fromPlugin = ports.from === NOTE_OUT
  const toPlugin = ports.to === NOTE_IN
  // dropped on the plugin itself, with no port: from what sends notes, it is on the port for notes
  const sender =
    !!from.event && !['instrument', 'midiOut', 'monitor', 'slider'].includes(from.event.kind)
  const dropped = ports.to === undefined && !!to.midi?.in && sender
  if (!fromPlugin && !toPlugin && !dropped) return undefined
  if (kind !== 'in') return false
  if (fromPlugin) return fromPluginFits(from, to, ports.to, toPlugin)
  return !!to.midi?.in && sender
}

/** Notes from the port of a plugin: to a plugin, at its port for notes, or to what shows or plays them. */
function fromPluginFits(
  from: GraphNode,
  to: GraphNode,
  port: string | undefined,
  toPlugin: boolean,
) {
  if (!from.midi?.out) return false
  if (to.midi?.in) return port === undefined || toPlugin
  return showsNotes(to) && to.event?.kind !== 'slider' && port !== NOTE_IN
}

/** The clock goes from a transport to what follows one, and to no other port; `undefined` when the cable is not of the clock. */
function clockFits(
  from: GraphNode,
  to: GraphNode,
  kind: 'in' | 'param',
  ports: { from?: string; to?: string },
): boolean | undefined {
  if (from.event?.kind !== 'transport' && ports.from !== CLOCK_OUT && ports.to !== CLOCK_IN)
    return undefined
  return (
    from.event?.kind === 'transport' &&
    followsClock(to) &&
    kind === 'in' &&
    (ports.from === undefined || ports.from === CLOCK_OUT) &&
    (ports.to === undefined || ports.to === CLOCK_IN)
  )
}

/**
 * Whether a link can go from the output of a node to the input of another: sound to
 * sound or to a parameter, notes from a keyboard or a sequence to an instrument, or from or to the port for notes
 * of a plugin, which is the `ports`.
 */
export function fits(
  from: GraphNode,
  to: GraphNode,
  kind: 'in' | 'param',
  ports: { from?: string; to?: string } = {},
) {
  if (from.id === to.id) return false
  const clock = clockFits(from, to, kind, ports)
  if (clock !== undefined) return clock
  const notes = notesBetween(from, to, kind, ports)
  if (notes !== undefined) return notes
  // a tip points at what it is about, and only a tip or an info goes into one
  if (saysKind(to.event?.kind)) return saysKind(from.event?.kind) && kind === 'in'
  if (saysKind(from.event?.kind)) return kind === 'in'
  // nothing goes into a slider, and it goes to a parameter alone
  if (to.event?.kind === 'slider') return false
  if (from.event?.kind === 'slider')
    return from.event.variable === undefined && kind === 'param' && !to.event
  if (from.event) return notesFit(from.event, to, kind)
  return !to.event
}
