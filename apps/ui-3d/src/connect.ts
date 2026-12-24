// What a node can be wired to: its parameters, and which links fit.
import type { GraphNode } from '@wada-wada/graph'
import { saysKind } from './nodes/tip.ts'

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

/**
 * Whether a link can go from the output of a node to the input of another: sound to
 * sound or to a parameter, notes from a keyboard or a sequence to an instrument.
 */
export function fits(from: GraphNode, to: GraphNode, kind: 'in' | 'param') {
  if (from.id === to.id) return false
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
