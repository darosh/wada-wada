import {
  lastWrittenValue,
  paramEditing,
  readMeta,
  type GraphNode,
  type NodeCell,
} from '@wada-wada/graph'
import type { Workspace } from '../workspace.svelte.ts'
import type { Result } from './types.ts'

export interface NodeSnapshot {
  id: string
  type: string
  /** The values of the parameters: of what plays, or else those that the code sets. */
  params: Record<string, number>
  /** The properties, such as `type`, of what plays. */
  props: Record<string, string | number | boolean>
  /** The cell in the view that is on (folded or not), when the document says one. */
  position?: NodeCell
  /** The line of the code that makes it. */
  line?: number
  /** The library objects it is part of, outermost first. */
  group?: string
  /** A node made inside a composite: the composite. */
  within?: string
  /** A composite: the nodes its constructor made. */
  members?: string[]
  /** Not on screen: the nodes made of others are folded, and this is one of the members. */
  hidden?: true
  /** A transport of the code, while it runs: what it says now. The tempo is the one that is set on it, which the code does not keep. */
  transport?: {
    playing: boolean
    bpm: number
    signature: [number, number]
    /** From 1. */
    bar: number
    beatInBar: number
  }
  muted: boolean
  soloed: boolean
  bypassed: boolean
}

export interface EdgeSnapshot {
  id: string
  from: string
  to: string
  kind: string
  param?: string
  /** The composite that the cable leaves, when it starts at a node inside it: `from` is that node. */
  leaves?: string
}

/**
 * A composite sends what it makes from its last node, so its cables start inside it. The outermost
 * composite that the cable goes out of, when there is one.
 */
function compositeLeft(nodes: GraphNode[], from: string, to: string) {
  let left: string | undefined
  let at = nodes.find((n) => n.id === from)
  while (at?.within) {
    const parent = nodes.find((n) => n.id === at!.within)
    if (!parent || parent.id === to || parent.members?.includes(to)) break
    left = parent.id
    at = parent
  }
  return left
}

/** The most nodes that a snapshot lists, unless it is asked for more. */
export const DEFAULT_LIMIT = 100

/** What the code says a param is, when it says: the number in it, or the line that an edit wrote. */
function writtenValue(w: Workspace, node: GraphNode, name: string) {
  try {
    return (
      paramEditing(w.code, w.session.graph, node.id, name).main?.value ??
      lastWrittenValue(w.code, node.id, name)
    )
  } catch {
    return undefined
  }
}

/**
 * The values of the params: of what plays while it plays. When it does not, those of the code, as
 * what played last is not what is written; and where the code does not say, what the warm-up found.
 */
export function paramsOf(w: Workspace, node: GraphNode) {
  const params: Record<string, number> = {}
  const live = w.session.live[node.id]?.params
  for (const name of Object.keys(live ?? node.params)) {
    const value =
      (w.session.playing ? live?.[name]?.value : undefined) ??
      writtenValue(w, node, name) ??
      live?.[name]?.value
    // the audio engine keeps floats of 32 bits: 0.2 comes back as 0.20000000298
    if (typeof value === 'number') params[name] = Number(value.toPrecision(7))
  }
  return params
}

function propsOf(w: Workspace, id: string) {
  const props: Record<string, string | number | boolean> = {}
  for (const [name, setting] of Object.entries(w.session.live[id]?.settings ?? {}))
    if (setting.value !== undefined) props[name] = setting.value
  return props
}

import { blocksOf, codeOf } from './layout.ts'

/** The lines of a text: one that ends with a line break has no empty line after it. */
export const linesOf = (text: string) => {
  const lines = text.split('\n')
  if (lines.length > 1 && lines.at(-1) === '') lines.pop()
  return lines
}

const lineCount = (text: string) => linesOf(text).length

/** What a transport of the code says, while it runs. */
function transportOf(w: Workspace, id: string) {
  const found = w.session.playing ? w.session.live[id]?.transport : undefined
  if (!found) return {}
  const { playing, bpm, signature, bar, beatInBar } = found
  return { transport: { playing, bpm, signature, bar, beatInBar } }
}

/** What an agent reads: the document, the graph with places and values, and how it runs. */
export function snapshot(
  w: Workspace,
  limit = DEFAULT_LIMIT,
  withDocument = true,
): Result<{
  /** The text. Left out when the call says so: it is read in lines then. */
  document?: string
  /** How many lines the text has. */
  lines: number
  /** The layout blocks at the end of the file, apart from the text: kept when `setSource` brings none. */
  layout?: string
  /** `collapsed`: the nodes made of others are shown folded, and places are those of that view. `floor`: the floor of the camera, where a new node goes (0 is the first, up is 1). */
  view: { collapsed: boolean; floor: number }
  nodes: NodeSnapshot[]
  edges: EdgeSnapshot[]
  run: {
    playing: boolean
    ready: boolean
    pending: boolean
    restarts: number
    /** Why the last run was made, when an edit that could not be put in place on what plays made it. */
    restartReason?: string
  }
  errors: string[]
  selected: string[]
  /** How many nodes are left out. */
  more?: number
}> {
  const { session } = w
  const meta = readMeta(w.code).meta
  // as the view takes them: the folded view has places of its own, over those of the open one
  const cells = w.folded ? { ...meta?.cells, ...meta?.collapsed } : meta?.cells
  const all = session.graph.nodes
  const nodes = all.slice(0, limit).map((node): NodeSnapshot => {
    const position = cells?.[node.id]
    return {
      id: node.id,
      type: node.type,
      params: paramsOf(w, node),
      props: propsOf(w, node.id),
      ...transportOf(w, node.id),
      ...(position ? { position } : {}),
      ...(node.source?.line ? { line: node.source.line } : {}),
      ...(node.group?.length ? { group: node.group.map((g) => g.name).join('/') } : {}),
      ...(node.within ? { within: node.within } : {}),
      ...(w.folded && node.within ? { hidden: true as const } : {}),
      ...(node.members ? { members: [...node.members] } : {}),
      muted: session.muted.has(node.id),
      soloed: session.soloed.has(node.id),
      bypassed: session.bypassed.has(node.id),
    }
  })
  const shown = new Set(nodes.map((n) => n.id))
  const edges = session.graph.edges
    .filter((e) => shown.has(e.from) && shown.has(e.to))
    .map((e): EdgeSnapshot => {
      const leaves = compositeLeft(session.graph.nodes, e.from, e.to)
      return {
        id: e.id,
        from: e.from,
        to: e.to,
        kind: e.kind,
        ...(e.param ? { param: e.param } : {}),
        ...(leaves ? { leaves } : {}),
      }
    })
  return {
    ok: true,
    ...(withDocument ? { document: codeOf(w.code) } : {}),
    lines: lineCount(codeOf(w.code)),
    ...(blocksOf(w.code) ? { layout: blocksOf(w.code) } : {}),
    view: { collapsed: w.folded, floor: w.view?.floor?.() ?? 0 },
    nodes,
    edges,
    run: {
      playing: session.playing,
      ready: session.ready,
      pending: session.pending,
      restarts: session.restarts,
      ...(session.restartReason ? { restartReason: session.restartReason } : {}),
    },
    errors: [...session.errors],
    selected: [...w.selected],
    ...(all.length > nodes.length ? { more: all.length - nodes.length } : {}),
  }
}
