import type { Graph, GraphEdge, GraphNode } from '@wada-wada/graph'

export const node = (id: string, type = 'GainNode', inputs = 1, outputs = 1): GraphNode => ({
  id,
  key: id,
  type,
  inputs,
  outputs,
  instances: { created: 1, alive: 1, started: 0, ended: 0 },
  params: {},
  props: {},
})

export const edge = (from: string, to: string, param?: string): GraphEdge => ({
  id: `${from}>${to}${param ? `.${param}` : ''}`,
  from,
  to,
  kind: param ? 'modulation' : 'audio',
  param,
  output: 0,
  input: 0,
  sources: [],
  live: 1,
  total: 1,
})

/** An id starting with `out` is a destination. */
export const graph = (ids: string[], links: [string, string][]): Graph => ({
  nodes: ids.map((id) =>
    id.startsWith('out') ? node(id, 'AudioDestinationNode', 1, 0) : node(id),
  ),
  edges: links.map(([from, to]) => edge(from, to)),
})
