// What the view shows of a graph: the tips and infos and their cables as the text has them now, and
// none of what is deleted and not run yet.
import { withTipCables, type Graph, type GraphNode } from '@wada-wada/graph'

export function shownGraph(
  graph: Graph,
  code: string,
  tips: readonly GraphNode[],
  deleted: ReadonlySet<string>,
  infos: readonly GraphNode[] = [],
): Graph {
  const all = [
    ...graph.nodes.filter((n) => n.type !== 'Tip' && n.type !== 'Info'),
    ...tips,
    ...infos,
  ]
  return {
    nodes: all.filter((n) => !deleted.has(n.id)),
    edges: withTipCables(code, all, graph.edges).filter(
      (e) => !deleted.has(e.from) && !deleted.has(e.to),
    ),
  }
}
