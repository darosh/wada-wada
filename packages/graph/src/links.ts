// Linking between the graph and the source text, both ways.
import type { Graph, SourceSite } from './model.ts'

/** Every place in the source that concerns a node or edge, the creation first. */
export function sourcesOf(graph: Graph, id: string): SourceSite[] {
  const edge = graph.edges.find((e) => e.id === id)
  if (edge) return edge.sources
  const node = graph.nodes.find((n) => n.id === id)
  if (!node) return []
  const all = [
    ...(node.source ? [node.source] : []),
    ...Object.values(node.params).flatMap((p) => p.sources),
    ...Object.values(node.props).flat(),
  ]
  return [...new Set(all)]
}

/** The nodes and edges of the smallest piece of source around a position. */
export function findAt(graph: Graph, position: number): string[] {
  let best = Infinity
  let found: string[] = []
  for (const { id } of [...graph.nodes, ...graph.edges]) {
    for (const { start, end } of sourcesOf(graph, id)) {
      if (position < start || position > end || end - start > best) continue
      if (end - start < best) found = []
      best = end - start
      if (!found.includes(id)) found.push(id)
    }
  }
  return found
}
