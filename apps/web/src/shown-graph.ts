// What the view shows of a graph: the tips and infos and their cables as the text has them now, and
// none of what is deleted and not run yet.
import { collapseGraph, withTipCables, type Graph, type GraphNode } from '@wada-wada/graph'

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

/** What the view shows: that graph, with the groups folded into their nodes when they are. */
export function viewGraph(
  graph: Graph,
  code: string,
  tips: readonly GraphNode[],
  infos: readonly GraphNode[],
  deleted: ReadonlySet<string>,
  loading: boolean,
  folded: boolean,
): Graph {
  // not before the graph is there: alone they would be laid out on a bare grid, under the loader
  const waiting = loading
  return collapseGraph(
    shownGraph(graph, code, waiting ? [] : tips, deleted, waiting ? [] : infos),
    folded ? graph.nodes.filter((n) => n.members).map((n) => n.id) : [],
  )
}
