// What is near the pointer in the technical view: the port that a cable starts at or ends on.
import { TECH } from '../config.ts'
import type { ViewState } from '../hud-text.ts'
import type { Vec3 } from '../line.ts'
import type { PortWanted } from '../near.ts'
import type { TechScene } from './scene.ts'

type Place = { x: number; y: number }

/** The port, of those that `wanted` takes, closest to a place and within reach. */
export function techPortNear(
  scene: TechScene,
  state: ViewState | undefined,
  place: Place,
  wanted: PortWanted,
  project: (at: Vec3) => Place | undefined,
) {
  let found: { node: string; port: string } | undefined
  let best = Infinity
  for (const { id } of state?.graph.nodes ?? []) {
    if (state?.unwired?.[id] || !scene.shown(id)) continue
    for (const port of scene.possiblePorts(id)) {
      if (!wanted(id, port)) continue
      const world = scene.portAt(id, port.id)
      const there = world && project(world)
      const off = there ? Math.hypot(place.x - there.x, place.y - there.y) : Infinity
      if (off < TECH.reach && off < best) [found, best] = [{ node: id, port: port.id }, off]
    }
  }
  return found
}
