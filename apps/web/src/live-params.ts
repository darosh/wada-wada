// What a running patch can take from an edit of the text that is not made through its param: the
// numbers of params that changed, to be put in place without running the document again.
import { paramEditing, type Graph } from '@wada-wada/graph'

/** A document and the graph made from it, whose source links point into it. */
export interface Version {
  code: string
  graph: Graph
}

export interface ParamChange {
  node: string
  param: string
  value: number
  /** Where the number is in the new text. */
  start: number
}

/**
 * The params that have a number in both texts, a different one, and that can be given the new one
 * while they play. The nodes are the same in both: the shape of the document did not change.
 * `names` says which params a node has: the graph lists only those that the code uses, and what
 * plays knows them all.
 */
export function changedParams(
  before: Version,
  after: Version,
  names: (node: string) => string[],
): ParamChange[] {
  const changes: ParamChange[] = []
  for (const node of after.graph.nodes) {
    if (!before.graph.nodes.some((n) => n.id === node.id)) continue
    for (const param of new Set([...Object.keys(node.params), ...names(node.id)])) {
      const now = paramEditing(after.code, after.graph, node.id, param)
      if (!now.live || !now.main) continue
      const was = paramEditing(before.code, before.graph, node.id, param).main
      if (was && was.value !== now.main.value)
        changes.push({ node: node.id, param, value: now.main.value, start: now.main.start })
    }
  }
  return changes
}
