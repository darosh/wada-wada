// What the app works out of the graph and the selection: plain functions, for the page to derive from.
import { isEventNode, sourcesOf, wiringReason, type Graph, type GraphNode } from '@wada-wada/graph'
import type { ScopeTarget } from '@wada-wada/sandbox'
import { rangeOfParam } from './slider-range.ts'

/** A node is watched at its output, a cable at the output it comes from. */
export function scopeTargetOf(
  graph: Graph,
  id: string,
  /** The cables of the code that make a cable of the collapsed view. */
  cables: readonly string[],
): ScopeTarget | undefined {
  // a cable of the collapsed view is watched where the cable of the code comes from
  const edge = graph.edges.find((e) => e.id === (cables[0] ?? id))
  if (edge)
    return /event|tip/.test(edge.kind) ? undefined : { node: edge.from, output: edge.output }
  const node = graph.nodes.find((n) => n.id === id)
  // notes have no signal to look at, nor has a plugin that only sends them
  return node && !isEventNode(node) && !(node.midi && !node.outputs)
    ? { node: id, output: 0 }
    : undefined
}

/** The node is one that has notes to show. */
export const hasNotes = (graph: Graph, id: string) =>
  graph.nodes.some(
    (n) =>
      n.id === id &&
      (!!n.midi?.out ||
        ['MidiIn', 'MidiOut', 'MidiMonitor', 'Keyboard', 'Pad', 'Instrument', 'Clip'].includes(
          n.type,
        )),
  )

/** The edit that the X in the corner makes: of the first selected node or cable. */
export function removalOf(
  graph: Graph,
  selected: readonly string[],
  cables: readonly string[],
  editing: boolean,
) {
  const [id] = selected
  if (id === undefined || !editing) return
  if (graph.nodes.some((n) => n.id === id)) return { type: 'delete', node: id } as const
  // a cable of the collapsed view is one of the code, if it is made of one
  const [cable, ...others] = cables
  if (cable !== undefined && !others.length) return { type: 'disconnect', edge: cable } as const
}

/** The nodes that no cable can be drawn from or to, with why: say, a node made in a loop. */
export const unwiredOf = (graph: Graph, code: string | undefined): Record<string, string> =>
  code === undefined
    ? {}
    : Object.fromEntries(
        graph.nodes.flatMap(({ id }) => {
          const why = wiringReason(code, graph, id)
          return why ? [[id, why]] : []
        }),
      )

/** The range that a Parameter slider takes from what it is connected to. */
export function rangeBetween(
  graph: Graph,
  from: string,
  param: string | undefined,
  live: Parameters<typeof rangeOfParam>[1],
) {
  const isSlider = graph.nodes.some((n) => n.id === from && n.type === 'Slider')
  return isSlider && param ? rangeOfParam(param, live) : undefined
}

/** What the computer keyboard plays: the selected keyboards of the graph. */
export const keyboardsOf = (graph: Graph, selected: readonly string[]) =>
  selected.filter((id) => graph.nodes.some((n) => n.id === id && n.event?.kind === 'keyboard'))

/** The MIDI nodes: each plays the instruments it is connected to, selected or not. */
export const midiInputsOf = (graph: Graph, routed: (id: string) => readonly string[]) =>
  graph.nodes.flatMap(({ id, event }) =>
    event?.kind === 'midi'
      ? [{ id, channel: event.channel, device: event.device, names: routed(id) }]
      : [],
  )

/** The text of a tip that is picked alone, for the user to type over: selected in the code. */
export function typeOverOf(selected: readonly string[], tips: readonly GraphNode[]) {
  const [id, ...more] = selected
  const { source } = (id?.startsWith('tip:') && !more.length && tips.find((t) => t.id === id)) || {}
  if (!id || !source) return undefined
  // the text of a tip of the block is a string: inside its quotes, so typing keeps them
  const quoted = +!id.startsWith('tip:@')
  return { start: source.start + quoted, end: source.end - quoted }
}

/** Where the selected are in the code. */
export const marksOf = (
  selected: readonly string[],
  tips: readonly GraphNode[],
  infos: readonly GraphNode[],
  shown: Graph | undefined,
) =>
  selected.flatMap((id) =>
    id.startsWith('tip:')
      ? (tips.find((t) => t.id === id)?.source ?? [])
      : id.startsWith('info:')
        ? (infos.find((t) => t.id === id)?.source ?? [])
        : shown
          ? sourcesOf(shown, id)
          : [],
  )

/** The example or local file before or after the open one: one ring, going round at the ends. */
export function nextInRing(
  examples: readonly string[],
  slots: readonly number[],
  open: { slot: number | undefined; name: string },
  by: 1 | -1,
) {
  const ring = [...examples.map((example) => ({ example })), ...slots.map((n) => ({ n }))]
  if (!ring.length) return undefined
  const at = ring.findIndex((r) =>
    'n' in r ? r.n === open.slot : open.slot === undefined && r.example === open.name,
  )
  // from nowhere, from the first or the last
  const from = at < 0 && by < 0 ? 0 : at
  return ring[(from + by + ring.length) % ring.length]!
}
