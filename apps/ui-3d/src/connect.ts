// What a node can be wired to: its parameters, and which links fit.
import type { GraphNode } from '@wada-wada/graph'

/** The parameters of a node, which a signal can modulate. */
export const paramsOf = (node: GraphNode, known: readonly string[] = []): string[] =>
  node.event ? [] : [...new Set([...known, ...Object.keys(node.params)])]

/**
 * Whether a link can go from the output of a node to the input of another: sound to
 * sound or to a parameter, notes from a keyboard or a sequence to an instrument.
 */
export function fits(from: GraphNode, to: GraphNode, kind: 'in' | 'param') {
  if (from.id === to.id) return false
  // a tip says something, and is not wired
  if (from.event?.kind === 'tip' || to.event?.kind === 'tip') return false
  if (from.event) {
    const [sends, takes] = [from.event.kind, to.event?.kind]
    // a sequence can not send MIDI yet: its notes are in the sandbox
    const takesNotes =
      takes === 'midiOut' || takes === 'monitor' || takes === 'keyboard' || takes === 'pad'
    const sinks = sends === 'instrument' || sends === 'midiOut' || sends === 'monitor'
    if (takesNotes) return kind === 'in' && sends !== 'clip' && !sinks
    return takes === 'instrument' && kind === 'in' && !sinks
  }
  return !to.event
}
