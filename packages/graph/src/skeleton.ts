// What a warm-up found stays on screen until the real run makes it.
import type { Graph } from './model.ts'

/** The real ones in the place of those with the same id, and the rest of them after. */
function over<T extends { id: string }>(real: T[], skeleton: T[], empty: (item: T) => T): T[] {
  const made = new Map(real.map((item) => [item.id, item]))
  const known = new Set(skeleton.map((item) => item.id))
  return [
    ...skeleton.map((item) => made.get(item.id) ?? empty(item)),
    ...real.filter((item) => !known.has(item.id)),
  ]
}

/**
 * The graph of a run over that of a warm-up, matched by id. The order is the warm-up's,
 * which the 3D layout follows. What the run has not made yet has no key and no counts.
 */
export const withSkeleton = (graph: Graph, skeleton: Graph): Graph => ({
  nodes: over(graph.nodes, skeleton.nodes, (node) => ({
    ...node,
    key: '',
    instances: { created: 0, alive: 0, started: 0, ended: 0 },
  })),
  edges: over(graph.edges, skeleton.edges, (edge) => ({ ...edge, live: 0, total: 0 })),
})
