// Cables of the clock, written in the code: a transport to what follows it, and to another transport that starts with it.
import type { Change } from './changes.ts'
import { nameOf } from './event-names.ts'
import { followSites, startSites } from './followers.ts'
import type { Graph, GraphEdge, GraphNode } from './model.ts'
import type { AnyNode, Program } from './program.ts'
import { refuse, remove } from './text.ts'
import { transportsOf } from './transports.ts'

/** Whether notes sent to a node arrive at another, over the cables that there are. */
export function reaches(graph: Graph, from: string, to: string): boolean {
  const seen = new Set<string>()
  const todo = [from]
  for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
    if (id === to) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const e of graph.edges) if (e.kind === 'event' && e.from === id) todo.push(e.to)
  }
  return false
}

/**
 * A transport to what follows it: `{ transport: name }` in the options of the call that makes the follower, which is a sequence
 * (`play`) or a Jig (`loadJig`) of the top level. One that follows another transport follows this one instead.
 */
export function connectClock(
  document: string,
  program: Program,
  graph: Graph,
  source: GraphNode,
  target: GraphNode,
): Change[] {
  if (source.type !== 'Transport') refuse('a transport is connected from, to what follows it')
  if (target.type === 'Transport') return startTogether(document, program, graph, source, target)
  const site =
    followSites(program).find((s) => s.node === target.id) ??
    refuse(
      `${target.id} does not follow a transport: it is not made by \`play\` or \`loadJig\` at the top level`,
    )
  const name = nameOf(source.id)
  const declared = transportsOf(document).find((t) => t.name === name)
  if (declared && declared.end > site!.call.start)
    refuse(`${name} is declared below ${target.id}: move it above first`)
  const option = name === 'transport' ? 'transport' : `transport: ${name}`
  const { call, options, property } = site!
  if (property) {
    if (site!.transport === source.id) refuse('already connected')
    return [{ from: property.start, to: property.end, insert: option }]
  }
  const args = call.arguments as AnyNode[]
  if (options?.type === 'ObjectExpression') {
    const last = (options.properties as AnyNode[]).at(-1)
    return [
      last
        ? { from: last.end, to: last.end, insert: `, ${option}` }
        : { from: options.start, to: options.end, insert: `{ ${option} }` },
    ]
  }
  if (options)
    refuse(`the options of ${target.id} are not written out: \`transport\` cannot be added to them`)
  if (args.length < 2)
    refuse(
      `the call that makes ${target.id} has no ${args.length ? 'voices' : 'arguments'} to put options after`,
    )
  const end = args.at(-1)!.end
  return [{ from: end, to: end, insert: `, { ${option} }` }]
}

/** `b.startWith(a);` after both are declared: `b` starts when `a` reaches its next bar, or at once if `a` is not rolling. */
function startTogether(
  document: string,
  program: Program,
  graph: Graph,
  source: GraphNode,
  target: GraphNode,
): Change[] {
  if (source.id === target.id) refuse('a transport does not start with itself')
  const starts = startSites(program)
  if (starts.some((s) => s.from === source.id && s.to === target.id)) refuse('already connected')
  if (reaches(graph, target.id, source.id))
    refuse('that would be a loop: each would wait for the other')
  const [a, b] = [source, target].map((n) => nameOf(n.id))
  const sites = transportsOf(document)
  const ends = [a, b].map((name) => sites.find((t) => t.name === name)?.end)
  if (ends.includes(undefined)) refuse('a transport of the code is not found')
  // after both are declared, and after the other starts that there are
  let at = Math.max(...(ends as number[]))
  for (const s of starts) if (s.statement.start >= at) at = Math.max(at, s.statement.end)
  return [{ from: at, to: at, insert: `\n${b}.startWith(${a});` }]
}

/** Takes the option `transport` out of the call of what followed it. */
export function disconnectClock(document: string, program: Program, edge: GraphEdge): Change[] {
  if (edge.to.startsWith('transport:')) {
    const start =
      startSites(program).find((s) => s.from === edge.from && s.to === edge.to) ??
      refuse('the cable is not written as a plain `startWith` of the top level')
    return [remove(document, start!.statement)]
  }
  const site =
    followSites(program).find((s) => s.node === edge.to && s.transport === edge.from) ??
    refuse('the cable is not written as the option `transport` of a call')
  const { options, property } = site!
  const list = options!.properties as AnyNode[]
  const at = list.indexOf(property!)
  if (list.length === 1) {
    // all that the options say: the argument goes, with the comma before it
    const args = site!.call.arguments as AnyNode[]
    const before = args[args.indexOf(options!) - 1]!
    return [{ from: before.end, to: options!.end, insert: '' }]
  }
  return at > 0
    ? [{ from: list[at - 1]!.end, to: property!.end, insert: '' }]
    : [{ from: property!.start, to: list[1]!.start, insert: '' }]
}
