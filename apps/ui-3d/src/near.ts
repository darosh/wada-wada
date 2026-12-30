// What is near the pointer in the 3D view: a node, a port, and what a cable being drawn may take.

import type { View3D } from '@pixi/3d'
import { BALL, NODE } from './config.ts'
import { fits, paramsOf } from './connect.ts'
import type { ViewState } from './hud-text.ts'
import { discOf } from './knob.ts'
import type { Vec3 } from './line.ts'
import { editableOf } from './nodes/index.ts'
import { saysText } from './nodes/tip.ts'
import { inletOf } from './view-math.ts'
import type { Scene } from './scene.ts'

type Place = { x: number; y: number }

/** What the looking needs: where things are on the screen. */
export interface Near {
  view: View3D
  scene: Scene
  /** The screen place of a place in the world. */
  project: (at: Vec3) => Place | undefined
}

export type PortWanted = (
  node: string,
  port: { id: string; kind: 'in' | 'param' | 'out'; tip?: 'from' | 'to' },
) => boolean

/** The node whose middle is closest to a place, if it is within its ball: where a cable goes, though balls overlap. */
export function nodeNear({ view, scene }: Near, place: Place) {
  let found: string | undefined
  let best = BALL.radius / NODE.radius
  for (const id of scene.centers.keys()) {
    const disc = scene.shown(id) ? discOf(view, scene, id) : undefined
    if (!disc) continue
    const off = Math.hypot(place.x - disc.middle.x, place.y - disc.middle.y) / disc.radius
    if (off < best) [found, best] = [id, off]
  }
  return found
}

/** The port that is under a place, among those that `wanted` takes. */
export function portNear(
  { view, scene, project }: Near,
  state: ViewState | undefined,
  place: Place,
  wanted: PortWanted,
) {
  let found: { node: string; port: string } | undefined
  let best = Infinity
  for (const { id } of state?.graph.nodes ?? []) {
    if (state?.unwired?.[id] || !scene.shown(id)) continue
    const disc = discOf(view, scene, id)
    if (!disc) continue
    const reach = Math.max(12, disc.radius * 0.3)
    for (const port of scene.portsOf(id)) {
      if (!wanted(id, port)) continue
      const world = scene.portAt(id, port.id)
      const there = world && project(world)
      const off = there ? Math.hypot(place.x - there.x, place.y - there.y) : Infinity
      if (off < reach && off < best) [found, best] = [{ node: id, port: port.id }, off]
    }
  }
  return found
}

/** The node stays the target while the pointer goes out to one of its arrows. */
export function retargeted(near: Near, targeted: string | undefined, at: Place | undefined) {
  const closest = at && nodeNear(near, at)
  const disc = targeted && discOf(near.view, near.scene, targeted)
  if (closest) return closest
  if (!disc || !at || Math.hypot(at.x - disc.middle.x, at.y - disc.middle.y) > disc.radius * 2.2)
    return undefined
  return targeted
}

/** The parameters of the target that nothing is connected to, and that the cable from `from` may take. */
export function offersOf(
  state: ViewState,
  from: string,
  targeted: string | undefined,
  known: ReadonlyMap<string, string[]>,
) {
  const result = new Map<string, string[]>()
  const graph = state.graph
  const source = graph.nodes.find((n) => n.id === from)
  const node = graph.nodes.find((n) => n.id === targeted)
  if (!node || state.unwired?.[node.id] || (source && !fits(source, node, 'param'))) return result
  const names = paramsOf(node, [
    ...(editableOf(node.type)?.params ?? []),
    ...(known.get(node.id) ?? []),
  ]).filter((name) => !graph.edges.some((e) => e.to === node.id && e.param === name))
  if (names.length) result.set(node.id, names)
  return result
}

/**
 * Where a cable that is let go ends: on an input, or on a node, which takes its sound input.
 * `from` is the node it started at, by `fromPort`.
 */
export function wireEndOf(
  state: ViewState | undefined,
  from: ViewState['graph']['nodes'][number],
  fromPort: string,
  place: Place,
  by: {
    nodeNear: (place: Place) => string | undefined
    portNear: (place: Place, wanted: PortWanted) => { node: string; port: string } | undefined
  },
) {
  const nodeOf = (id: string) => state?.graph.nodes.find((n) => n.id === id)
  const port = by.portNear(place, (id, port) => {
    const node = nodeOf(id)
    return (
      !!node &&
      port.kind !== 'out' &&
      !port.tip &&
      fits(from, node, port.kind, { from: fromPort, to: port.id })
    )
  })
  if (port) return port
  const id = by.nodeNear(place)
  const node = id === undefined ? undefined : nodeOf(id)
  // a tip is not written in the code, so it can be about what no code can wire
  const wirable = saysText(from.type) || !state?.unwired?.[id!]
  if (node && wirable && fits(from, node, 'in', { from: fromPort }))
    return { node: node.id, port: inletOf(fromPort) }
}
