// The view of a graph in which the nodes that a node is made of are out of sight.
import type { Graph, GraphEdge } from './model.ts'

/**
 * The graph without the members of the nodes listed in `collapsed`, ids of nodes that are made
 * of others. A cable that went to or from a member goes to or from that node instead, and the
 * ones between members are gone. Only a view: where the nodes are is not touched.
 */
export function collapseGraph(graph: Graph, collapsed: readonly string[]): Graph {
  const folded = new Set(collapsed)
  const into = new Map<string, string>()
  for (const { id, members } of graph.nodes)
    if (members && folded.has(id)) for (const member of members) into.set(member, id)
  if (!into.size) return graph
  // a node in a collapsed node that is collapsed itself is in the outer one
  const outer = (id: string) => {
    let at = id
    for (let next = into.get(at); next !== undefined; next = into.get(at)) at = next
    return at
  }
  const edges = new Map<string, GraphEdge>()
  for (const edge of graph.edges) {
    const [from, to] = [outer(edge.from), outer(edge.to)]
    if (from === to) continue
    // the parameter of a node that is out of sight is not one of the node that it is in
    const moved = to !== edge.to
    const param = moved ? undefined : edge.param
    const id = `${from}>${to}${param ? `.${param}` : ''}${edge.output || edge.input ? `:${edge.output}:${edge.input}` : ''}`
    const kept = edges.get(id)
    if (kept) {
      kept.sources = [...kept.sources, ...edge.sources]
      kept.live += edge.live
      kept.total += edge.total
    } else
      edges.set(id, {
        ...edge,
        id,
        from,
        to,
        param,
        // a cable into a parameter that is out of sight is one of sound
        kind: edge.param && !param ? 'audio' : edge.kind,
      })
  }
  return { nodes: graph.nodes.filter((n) => !into.has(n.id)), edges: [...edges.values()] }
}

/**
 * The cables of the code that a cable of a view is: itself, or in a collapsed view the ones that
 * went to or from what is out of sight, found by the places of the code that connect them.
 */
export function cablesBehind(graph: Graph, view: Graph, id: string): string[] {
  if (graph.edges.some((e) => e.id === id)) return [id]
  const folded = view.edges.find((e) => e.id === id)
  if (!folded) return []
  return graph.edges
    .filter((e) =>
      e.sources.some((s) => folded.sources.some((f) => f.file === s.file && f.start === s.start)),
    )
    .map((e) => e.id)
}
