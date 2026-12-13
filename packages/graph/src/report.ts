// What the sandbox observes, and how it becomes a graph. Sites are indexes into
// the table made by `trace`.
import type { Graph, GraphNode, GroupStep, SourceSite } from './model.ts'

/** Where a node sits in a library object. */
export interface ReportPart {
  /** Where the code got the object. */
  site?: number
  /** Type of the object. */
  root: string
  /** Objects between it and the node. */
  steps: GroupStep[]
  name: string
}

/** Where a node is made: its own line, or that of the library object it is part of. */
const siteOf = (node: ReportNode) => node.site ?? node.part?.site

export interface ReportNode {
  key: string
  type: string
  site?: number
  part?: ReportPart
  inputs?: number
  outputs?: number
  created: number
  collected: number
  started: number
  ended: number
  params: Record<string, { calls: Record<string, number>; sites: number[] }>
  props: Record<string, number[]>
}

export interface ReportEdge {
  from: string
  to: string
  param?: string
  output: number
  input: number
  sites: number[]
  live: number
  total: number
}

export interface Report {
  /** One per AudioContext. Its destination has the key `destination:<index>`. */
  contexts: { site?: number; retired?: boolean }[]
  nodes: ReportNode[]
  edges: ReportEdge[]
}

export function buildGraph(report: Report, sites: SourceSite[]): Graph {
  const at = (site: number | undefined) => (site === undefined ? undefined : sites[site])
  const all = (ids: number[]) => ids.flatMap((id) => at(id) ?? [])
  const ids = new Map<string, string>()
  const used = new Map<string, number>()

  const unique = (base: string, named: boolean) => {
    const n = (used.get(base) ?? 0) + 1
    used.set(base, n)
    return named && n === 1 ? base : `${base}#${n}`
  }
  // `playSnare/env`, or `BiquadFilterNode#2` without a variable
  const name = (type: string, source?: SourceSite) => {
    const { variable, fn } = source ?? {}
    const local = variable ?? type
    const base = fn && fn !== variable ? `${fn}/${local}` : local
    return unique(base, !!variable)
  }

  // destinations take their names first: a variable may be called `destination` too
  const destinations = report.contexts.flatMap((context, i) => {
    // there to be connected to, whether or not something is now
    if (context.retired) return []
    const key = `destination:${i}`
    const n = (used.get('destination') ?? 0) + 1
    used.set('destination', n)
    const id = n === 1 ? 'destination' : `destination#${n}`
    ids.set(key, id)
    return { id, key, site: context.site }
  })

  // in source order, so names don't depend on which voice played first
  const position = (node: ReportNode) => at(siteOf(node))?.start ?? Infinity
  const nodes: GraphNode[] = report.nodes
    .toSorted(
      (a, b) =>
        position(a) - position(b) || a.key.localeCompare(b.key, undefined, { numeric: true }),
    )
    .map((node) => {
      const source = at(siteOf(node))
      const { part } = node
      // `plucky/lfcf/input/filter`
      const group = part && [
        { name: at(part.site)?.variable ?? part.root, type: part.root },
        ...part.steps,
      ]
      const id = group
        ? unique([...group.map((step) => step.name), part.name].join('/'), true)
        : name(node.type, source)
      ids.set(node.key, id)
      const { created, collected, started, ended } = node
      return {
        id,
        key: node.key,
        type: node.type,
        source,
        inputs: node.inputs,
        outputs: node.outputs,
        group,
        instances: { created, alive: created - collected, started, ended },
        params: Object.fromEntries(
          Object.entries(node.params).map(([param, use]) => [
            param,
            { calls: use.calls, sources: all(use.sites) },
          ]),
        ),
        props: Object.fromEntries(Object.entries(node.props).map(([p, s]) => [p, all(s)])),
      }
    })

  for (const { id, key, site } of destinations) {
    nodes.push({
      id,
      key,
      type: 'AudioDestinationNode',
      inputs: 1,
      outputs: 0,
      source: at(site),
      instances: { created: 1, alive: 1, started: 0, ended: 0 },
      params: {},
      props: {},
    })
  }

  const edges = report.edges.flatMap((edge) => {
    const from = ids.get(edge.from)
    const to = ids.get(edge.to)
    if (!from || !to) return []
    const { param, output, input, live, total } = edge
    const ports = output || input ? `:${output}:${input}` : ''
    return {
      id: `${from}>${to}${param ? `.${param}` : ''}${ports}`,
      from,
      to,
      kind: param ? ('modulation' as const) : ('audio' as const),
      param,
      output,
      input,
      sources: all(edge.sites),
      live,
      total,
    }
  })

  return { nodes, edges }
}
