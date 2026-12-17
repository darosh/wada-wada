import { paramEditing, readMeta, type GraphNode } from '@wada-wada/graph'
import type { Workspace } from '../workspace.svelte.ts'
import type { Result } from './types.ts'

export interface NodeSnapshot {
  id: string
  type: string
  /** The values of the parameters: of what plays, or else those that the code sets. */
  params: Record<string, number>
  /** The properties, such as `type`, of what plays. */
  props: Record<string, string | number | boolean>
  /** The cell in the 3D view, when the document says one. */
  position?: [number, number]
  /** The line of the code that makes it. */
  line?: number
  /** The library objects it is part of, outermost first. */
  group?: string
  muted: boolean
  soloed: boolean
}

export interface EdgeSnapshot {
  id: string
  from: string
  to: string
  kind: string
  param?: string
}

/** The most nodes that a snapshot lists, unless it is asked for more. */
export const DEFAULT_LIMIT = 100

function paramsOf(w: Workspace, node: GraphNode) {
  const params: Record<string, number> = {}
  const live = w.session.live[node.id]?.params
  for (const name of Object.keys(live ?? node.params)) {
    let value: number | undefined = live?.[name]?.value
    if (value === undefined) {
      try {
        value = paramEditing(w.code, w.session.graph, node.id, name).main?.value
      } catch {
        value = undefined
      }
    }
    if (typeof value === 'number') params[name] = value
  }
  return params
}

function propsOf(w: Workspace, id: string) {
  const props: Record<string, string | number | boolean> = {}
  for (const [name, setting] of Object.entries(w.session.live[id]?.settings ?? {}))
    if (setting.value !== undefined) props[name] = setting.value
  return props
}

/** What an agent reads: the document, the graph with places and values, and how it runs. */
export function snapshot(
  w: Workspace,
  limit = DEFAULT_LIMIT,
): Result<{
  document: string
  nodes: NodeSnapshot[]
  edges: EdgeSnapshot[]
  run: { playing: boolean; ready: boolean; pending: boolean }
  errors: string[]
  selected: string[]
  /** How many nodes are left out. */
  more?: number
}> {
  const { session } = w
  const cells = readMeta(w.code).meta?.cells
  const all = session.graph.nodes
  const nodes = all.slice(0, limit).map((node): NodeSnapshot => {
    const position = cells?.[node.id]
    return {
      id: node.id,
      type: node.type,
      params: paramsOf(w, node),
      props: propsOf(w, node.id),
      ...(position ? { position } : {}),
      ...(node.source?.line ? { line: node.source.line } : {}),
      ...(node.group?.length ? { group: node.group.map((g) => g.name).join('/') } : {}),
      muted: session.muted.has(node.id),
      soloed: session.soloed.has(node.id),
    }
  })
  const shown = new Set(nodes.map((n) => n.id))
  const edges = session.graph.edges
    .filter((e) => shown.has(e.from) && shown.has(e.to))
    .map((e): EdgeSnapshot => ({
      id: e.id,
      from: e.from,
      to: e.to,
      kind: e.kind,
      ...(e.param ? { param: e.param } : {}),
    }))
  return {
    ok: true,
    document: w.code,
    nodes,
    edges,
    run: { playing: session.playing, ready: session.ready, pending: session.pending },
    errors: [...session.errors],
    selected: [...w.selected],
    ...(all.length > nodes.length ? { more: all.length - nodes.length } : {}),
  }
}
