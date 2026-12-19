// What the layout search is given: the graph as nodes with their widths, links and places.
import type { Graph, NodeCell } from '@wada-wada/graph'
import type { Problem } from '@wada-wada/layout-ga'
import { widthOf } from './footprint.ts'
import { groupsOf } from './group.ts'
import { layoutGraph } from './layout.ts'

/**
 * The search for the graph, from where its nodes are now, and from the layout that Reset layout
 * makes, so that it is never worse than that. The nodes in `keep` stay where they are.
 */
export function layoutProblem(
  graph: Graph,
  cells: Readonly<Record<string, NodeCell>>,
  keep: readonly string[] = [],
): Problem {
  const ids = new Set(graph.nodes.map((n) => n.id))
  // keeping all of them leaves nothing to search
  const kept = new Set(keep.filter((id) => ids.has(id) && cells[id]))
  if (kept.size >= ids.size) kept.clear()
  const current = Object.fromEntries(
    Object.entries(cells)
      .filter(([id]) => ids.has(id))
      .map(([id, [q, r]]) => [id, [q, r] as const]),
  )
  const reset = Object.fromEntries(
    [...layoutGraph(graph)].map(([id, { q, r }]) => [id, [q, r] as const]),
  )
  return {
    nodes: graph.nodes.map(({ id, type }) => ({
      id,
      width: widthOf(type),
      ...(kept.has(id) ? { fixed: true, at: current[id]! } : {}),
    })),
    edges: graph.edges.map(({ from, to }) => ({ from, to })),
    // what the outlines show: nodes of one function, library object or composite belong together
    // even where nothing links them
    groups: groupsOf(graph),
    seeds: [current, reset],
  }
}
