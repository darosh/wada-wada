// What a press on the boxes would do, as the cursor says it.
import type { CursorName } from '../cursor.ts'
import type { Target } from '../target.ts'
import type { TechScene } from './scene.ts'

/** As in the honeycomb: a link can be picked, a param changed or not, and a box only tells. */
export function techCursor(
  tech: Pick<TechScene, 'isLocked' | 'paramOf'>,
  target: Target,
): CursorName {
  if (!target || 'legend' in target) return 'idle'
  if ('link' in target) return 'select'
  if (target.zone === undefined) return 'idle'
  if (tech.isLocked(target.node, target.zone)) return 'disabled'
  return tech.paramOf(target.node, target.zone) ? 'across' : 'idle'
}

/** What is under the pointer, for the boxes to light. */
export function techHover(target: Target) {
  if (!target || 'legend' in target) return {}
  if ('link' in target) return { link: target.link }
  return { node: target.node, zone: target.zone }
}

/** The node that the pointer is at, whose outputs show themselves so that a cable can start. */
export const techNode = (target: Target) => (target && 'node' in target ? target.node : undefined)
