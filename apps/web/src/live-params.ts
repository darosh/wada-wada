// What a running patch can take from an edit of the text that is not made through its param: the
// numbers of params that changed, and the properties given another of their strings, to be put in
// place without running the document again.
import {
  choicesOf,
  paramEditing,
  propEditing,
  sliderEdit,
  sliderReads,
  variableSlidersOf,
  type Graph,
  type GraphNode,
} from '@wada-wada/graph'
import { isInMeta } from './apply.ts'
import type { Session } from './session.svelte.ts'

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
  const sliders = new Set(variableSlidersOf(after.code).map((s) => s.name))
  for (const node of after.graph.nodes) {
    if (!before.graph.nodes.some((n) => n.id === node.id)) continue
    for (const param of new Set([...Object.keys(node.params), ...names(node.id)])) {
      const now = paramEditing(after.code, after.graph, node.id, param)
      // a slider variable may give several params their value: each of them is set
      const slid = sliders.has(now.main?.constant ?? '') && node.instances.created === 1
      if (!(now.live || slid) || !now.main) continue
      const was = paramEditing(before.code, before.graph, node.id, param).main
      if (was && was.value !== now.main.value)
        changes.push({ node: node.id, param, value: now.main.value, start: now.main.start })
    }
  }
  return changes
}

export interface PropChange {
  node: string
  prop: string
  value: string | number
  /** Where the value is in the new text. */
  start: number
}

/** Whether the value is written where the property is set, and not in a variable that others read. */
const writtenInPlace = (node: GraphNode, prop: string, start: number) =>
  [node.source, ...(node.props[prop] ?? [])].some(
    (site) => site && start >= site.start && start < site.end,
  )

/**
 * The properties that have a number, or one of their known strings, in both texts, a different one,
 * written where the property is set. `names` says which properties a node has.
 */
export function changedProps(
  before: Version,
  after: Version,
  names: (node: string) => string[],
): PropChange[] {
  const changes: PropChange[] = []
  for (const node of after.graph.nodes) {
    if (!before.graph.nodes.some((n) => n.id === node.id)) continue
    for (const prop of names(node.id)) {
      const choices = choicesOf(node.type, prop)
      const now = propEditing(after.code, after.graph, node.id, prop)
      const value = now.main?.value
      const known = typeof value === 'string' ? choices?.includes(value) : typeof value === 'number'
      if (!now.live || !known) continue
      const was = propEditing(before.code, before.graph, node.id, prop).main
      if (was && was.value !== value && writtenInPlace(node, prop, now.main!.start))
        changes.push({
          node: node.id,
          prop,
          value: value as string | number,
          start: now.main!.start,
        })
    }
  }
  return changes
}

/** The params that a slider variable alone gives their value, of nodes made once. */
export function variableParams(
  { code, graph }: Version,
  variable: string,
  names: (node: string) => string[],
): { node: string; param: string }[] {
  return graph.nodes.flatMap(({ id, params, instances }) =>
    instances.created !== 1
      ? []
      : [...new Set([...Object.keys(params), ...names(id)])]
          .filter((param) => paramEditing(code, graph, id, param).main?.constant === variable)
          .map((param) => ({ node: id, param })),
  )
}

/**
 * Whether a new value of a slider variable is seen only after a new run: something reads it
 * that runs once, and is no param that can be set.
 */
export function runsAgain(version: Version, variable: string, names: (node: string) => string[]) {
  const { params, once } = sliderReads(version.code, variable)
  return once || params > variableParams(version, variable, names).length
}

/**
 * A slider that is being dragged tries its value on what plays: a Variable slider gives it to the
 * variable and to the params that only it sets, a Parameter slider to its target.
 */
export function previewSlider(
  session: Session,
  code: string,
  slider: string,
  name: string,
  chosen: number,
  names: (node: string) => string[],
) {
  const event = session.graph.nodes.find((n) => n.id === slider)?.event
  const variable = event?.kind === 'slider' ? event.variable : undefined
  if (variable !== undefined) {
    if (name !== 'value') return
    session.setVariable(variable, chosen)
    const version = { code, graph: session.graph }
    for (const { node, param } of variableParams(version, variable, names))
      void session.setParam(node, param, chosen)
    return
  }
  const { node, param, value } = sliderEdit(session.graph, {
    type: 'setParam',
    node: slider,
    param: name,
    value: chosen,
  })
  if (isInMeta(node)) return
  const { main, live } = paramEditing(code, session.graph, node, param)
  if (live) void session.setParam(node, param, value)
  if (main) session.preview(main.start, value)
}
