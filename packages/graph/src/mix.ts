// What mute, solo and bypass leave open. Playing state only: none of it is written to the code.
import { isEventNode, type Graph, type GraphNode } from './model.ts'

/**
 * What is muted and what is soloed: groups of names of nodes, a composite with its parts. And
 * what is bypassed: groups of names too, which let sound pass from their input to their output.
 */
export interface Mix {
  muted: string[][]
  soloed: string[][]
  bypassed: string[][]
}

/** A connection, between names of nodes. */
export interface Cable {
  from: string
  to: string
  /** It goes into a parameter. */
  param?: string
}

/**
 * Which cables stay open. A solo keeps the cables on a way into the node or out of it, with
 * the modulators of what is on the way. One that only modulates, and so can't be heard by
 * itself, keeps also what it modulates with its inputs. `sinks` are the destinations.
 *
 * The sandbox gets this function as text: it must use nothing declared outside of it.
 */
export function mixOf(
  cables: readonly Cable[],
  mix: Pick<Mix, 'muted' | 'soloed'>,
  sinks: readonly string[],
) {
  /** The nodes with all that they reach along cables, forward or back. */
  const reach = (from: Iterable<string>, back: boolean, which: (cable: Cable) => boolean) => {
    const found = new Set(from)
    for (const node of found)
      for (const cable of cables)
        if ((back ? cable.to : cable.from) === node && which(cable))
          found.add(back ? cable.from : cable.to)
    return found
  }
  const audio = (cable: Cable) => cable.param === undefined
  const solo = mix.soloed.length > 0
  const before = new Set(mix.soloed.flat())
  const after = new Set(before)
  for (const group of mix.soloed) {
    let out = reach(group, false, audio)
    if (!sinks.some((sink) => out.has(sink))) {
      out = reach(group, false, () => true)
      for (const { from, to, param } of cables)
        if (param !== undefined && out.has(from) && out.has(to)) before.add(to)
    }
    for (const node of out) after.add(node)
  }
  for (const { from, to, param } of cables)
    if (param !== undefined && after.has(to)) before.add(from)
  const into = reach(before, true, () => true)

  /** Out of a muted group, or into a muted destination, which nothing comes out of. */
  const muted = ({ from, to }: Cable) =>
    mix.muted.some(
      (group) =>
        group.includes(from) !== group.includes(to) && (group.includes(from) || sinks.includes(to)),
    )

  return {
    open: (cable: Cable) =>
      !muted(cable) &&
      (!solo ||
        into.has(cable.to) ||
        after.has(cable.from) ||
        (cable.param !== undefined && after.has(cable.to))),
    /** Not part of what a solo lets through. */
    silenced: (node: string) => solo && !into.has(node) && !after.has(node),
  }
}

/** The nodes that can be muted and soloed: those that make or pass sound. */
export const mixable = (graph: Graph) => graph.nodes.filter((n) => !isEventNode(n)).map((n) => n.id)

/**
 * The nodes that can be bypassed: those with one input and one output, such as filters and
 * delays, and composites of them. Sources and destinations cannot.
 */
export const bypassable = (graph: Graph) =>
  graph.nodes.filter((n) => !isEventNode(n) && n.inputs === 1 && n.outputs === 1).map((n) => n.id)

/** `mixed` when only some of the nodes are in the set. */
export function stateIn(set: ReadonlySet<string>, ids: readonly string[]) {
  const found = ids.filter((id) => set.has(id)).length
  return !found ? 'off' : found === ids.length ? 'on' : 'mixed'
}

/** All of the nodes into the set, or all of them out when all are in it. */
export function toggled(set: ReadonlySet<string>, ids: readonly string[]) {
  const next = new Set(set)
  const off = stateIn(set, ids) === 'on'
  for (const id of ids) {
    if (off) next.delete(id)
    else next.add(id)
  }
  return next
}

/**
 * A press of solo on these nodes. When it is exclusive, switching them on takes the place of
 * all other solos, as in Ableton Live.
 */
export function soloToggled(set: ReadonlySet<string>, ids: readonly string[], exclusive: boolean) {
  return exclusive && stateIn(set, ids) !== 'on' ? new Set(ids) : toggled(set, ids)
}

/**
 * The nodes of a graph, and those seen before in the same document that it has not yet, as one
 * made only while notes play. What the graph has owns its id and its key: a node that was
 * renamed has the key of the old name.
 */
export function nodesOf(graph: Graph, seen: Iterable<GraphNode>): GraphNode[] {
  const ids = new Set(graph.nodes.map((n) => n.id))
  const keys = new Set(graph.nodes.map((n) => n.key))
  return [...graph.nodes, ...[...seen].filter((n) => !ids.has(n.id) && !keys.has(n.key))]
}

/**
 * The groups of the muted and soloed nodes of a graph, named by `name`: a composite with
 * its parts. Ids of nodes that the graph has not are left out.
 */
export function mixGroups(
  graph: Graph,
  muted: ReadonlySet<string>,
  soloed: ReadonlySet<string>,
  name: (node: GraphNode) => string,
  bypassed: ReadonlySet<string> = new Set(),
): Mix {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const groups = (set: ReadonlySet<string>) =>
    [...set].flatMap((id) => {
      const node = byId.get(id)
      if (!node) return []
      const parts = (node.members ?? []).flatMap((member) => byId.get(member) ?? [])
      return [[node, ...parts].map(name)]
    })
  return {
    muted: groups(muted),
    soloed: groups(soloed),
    bypassed: groups(bypassed),
  }
}

/** What the view marks: the muted and bypassed nodes, and those that a solo silences. */
export function mixMarks(
  graph: Graph,
  muted: ReadonlySet<string>,
  soloed: ReadonlySet<string>,
  bypassed: ReadonlySet<string> = new Set(),
) {
  const mix = mixGroups(graph, muted, soloed, (n) => n.id, bypassed)
  const cables = graph.edges.filter((e) => e.kind !== 'event' && e.kind !== 'tip')
  const sinks = graph.nodes.filter((n) => n.type === 'AudioDestinationNode').map((n) => n.id)
  const { open, silenced } = mixOf(cables, mix, sinks)
  const out = new Set(mixable(graph).filter(silenced))
  return {
    muted: [...new Set(mix.muted.flat())],
    soloed: [...new Set(mix.soloed.flat())],
    bypassed: [...new Set(mix.bypassed.flat())],
    /** The cables that nothing goes through. */
    closed: cables.filter((cable) => !open(cable)).map((cable) => cable.id),
    // a composite is dimmed when all of it is silent
    silenced: graph.nodes
      .filter((n) => [n.id, ...(n.members ?? [])].every((id) => out.has(id)))
      .map((n) => n.id),
  }
}
