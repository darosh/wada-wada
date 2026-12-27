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
  /** The classes of a class of the code, its own first, down to the first of the browser. */
  bases?: string[]
  /** A Web Audio Module: it has the functions of one, whatever it extends. */
  wam?: boolean
  /** What a plugin takes and sends as MIDI, from its profile. */
  midi?: { in: boolean; out: boolean }
  site?: number
  part?: ReportPart
  /** The calls that led to its function, as sites, outermost first. Only in setup code. */
  via?: number[]
  /**
   * The calls that led to its function in any code, also in timers and notes, where `via` is
   * left out so that voices share a node. Only to find what a composite is made of.
   */
  nest?: number[]
  /** Made by a timer or a note too, and not only by setup code: the voices of one thing. */
  voiced?: boolean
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
  /** The cable of MIDI that a plugin sends to another: no sound goes through it. */
  midi?: boolean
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
  /**
   * Sites that have run. A `connect` of a node that forwards it to an inner node
   * reports no edge of its own, but it has still been reached.
   */
  reached?: number[]
}

const lineOf = (node: ReportNode) => `${node.site}:${node.type}`

/** What `node` was and did, added to `target`. */
function absorb(target: ReportNode, node: ReportNode) {
  target.created += node.created
  target.collected += node.collected
  target.started += node.started
  target.ended += node.ended
  for (const [name, use] of Object.entries(node.params)) {
    const mine = target.params[name] ?? { calls: {}, sites: [] }
    const calls = { ...mine.calls }
    for (const [call, n] of Object.entries(use.calls)) calls[call] = (calls[call] ?? 0) + n
    target.params[name] = { calls, sites: [...new Set([...mine.sites, ...use.sites])] }
  }
  for (const [name, list] of Object.entries(node.props))
    target.props[name] = [...new Set([...(target.props[name] ?? []), ...list])]
}

/** Edges with the same ends, after the nodes were folded, are one. */
function joinEdges(edges: ReportEdge[], into: Map<string, string>): ReportEdge[] {
  const joined = new Map<string, ReportEdge>()
  for (const edge of edges) {
    const from = into.get(edge.from) ?? edge.from
    const to = into.get(edge.to) ?? edge.to
    const key = `${from}>${to}.${edge.param ?? ''}:${edge.output}:${edge.input}`
    const found = joined.get(key)
    if (!found) joined.set(key, { ...edge, from, to })
    else {
      found.live += edge.live
      found.total += edge.total
      found.sites = [...new Set([...found.sites, ...edge.sites])]
    }
  }
  return [...joined.values()]
}

/**
 * A line that setup reached by several calls, and that timers or notes reach too, is one
 * node: what setup made of it were early voices. The others are folded into the one the
 * voices use, with their edges.
 */
function foldVoices(report: Report): Report {
  const kept = new Map<string, ReportNode>()
  for (const node of report.nodes)
    if (node.voiced && !node.part && node.site !== undefined)
      // the one that voices use is not told apart by who called it
      kept.set(lineOf(node), { ...node, via: undefined })
  if (!kept.size) return report
  const into = new Map<string, string>()
  const nodes: ReportNode[] = []
  for (const node of report.nodes) {
    const target = node.part ? undefined : kept.get(lineOf(node))
    if (!target) nodes.push(node)
    else if (target.key === node.key) nodes.push(target)
    else {
      into.set(node.key, target.key)
      absorb(target, node)
    }
  }
  return { ...report, nodes, edges: joinEdges(report.edges, into) }
}

const sameSite = (a: SourceSite, b: SourceSite) => a.file === b.file && a.start === b.start

/**
 * A node made by a call that made other nodes, such as `new Tremolo()` for a class that extends
 * `GainNode`, is made of them: they are its `members`, and each has it as what it is `within`.
 */
function nestComposites(nodes: GraphNode[], nests: Map<string, SourceSite[]>) {
  for (const node of nodes) {
    const chain = node.via?.length ? node.via : nests.get(node.key)
    if (!chain?.length) continue
    // the calls in between, such as a `forEach` of the constructor, are not nodes: the one it is
    // within is the innermost of the chain that is
    const owners = chain.map((site) =>
      nodes.find((n) => n !== node && n.source && sameSite(n.source, site)),
    )
    const parent = owners.findLast((owner) => owner)
    if (parent) node.within = parent.id
    for (const owner of owners) if (owner) (owner.members ??= []).push(node.id)
  }
}

export function buildGraph(input: Report, sites: SourceSite[]): Graph {
  const report = foldVoices(input)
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
  const name = (type: string, source?: SourceSite, caller?: SourceSite) => {
    const { variable, fn } = source ?? {}
    const local = variable ?? type
    const own = fn && fn !== variable ? `${fn}/${local}` : local
    const base = caller ? `${caller.fn ?? caller.variable ?? ''}/${own}`.replace(/^\//, '') : own
    return unique(base, !!variable)
  }
  // a line that is reached by several calls makes a node for each, named by who called
  const callers = new Map<string, Set<string>>()
  for (const node of report.nodes) {
    const line = `${node.site}:${node.type}`
    callers.set(line, (callers.get(line) ?? new Set()).add((node.via ?? []).join('.')))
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
      // calls written inside the function itself, as a `map`, are no way in to it
      const via = all(node.via ?? [])
      while (source?.fn && via.at(-1)?.fn === source.fn) via.pop()
      const split = (callers.get(`${node.site}:${node.type}`)?.size ?? 0) > 1
      const id = group
        ? unique([...group.map((step) => step.name), part.name].join('/'), true)
        : name(node.type, source, split ? via.at(-1) : undefined)
      ids.set(node.key, id)
      const { created, collected, started, ended } = node
      return {
        id,
        key: node.key,
        type: node.type,
        ...(node.bases ? { bases: node.bases } : {}),
        ...(node.wam ? { wam: true } : {}),
        ...(node.midi ? { midi: node.midi } : {}),
        source,
        inputs: node.inputs,
        outputs: node.outputs,
        group,
        via: via.length ? via : undefined,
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

  const nests = new Map<string, SourceSite[]>()
  for (const node of report.nodes) {
    if (!node.nest?.length) continue
    const chain = all(node.nest)
    const fn = at(siteOf(node))?.fn
    while (fn && chain.at(-1)?.fn === fn) chain.pop()
    nests.set(node.key, chain)
  }
  nestComposites(nodes, nests)

  const edges = report.edges.flatMap((edge) => {
    const from = ids.get(edge.from)
    const to = ids.get(edge.to)
    if (!from || !to) return []
    const { param, output, input, live, total, midi } = edge
    const ports = output || input ? `:${output}:${input}` : ''
    return {
      id: `${from}>${to}${param ? `.${param}` : ''}${midi ? '@midi' : ''}${ports}`,
      from,
      to,
      kind: midi ? ('event' as const) : param ? ('modulation' as const) : ('audio' as const),
      ...(midi ? { outPort: 'out:note', inPort: 'in:note' } : {}),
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
