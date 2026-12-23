// What of the camera is kept when the view goes from the honeycomb to the boxes, and back.
import type { Vector3 } from '@pixi/3d'

interface Where {
  x: number
  y: number
}

export interface KeptCamera {
  at: [number, number]
  /** Each view is framed from a distance of its own. */
  reach: number
  placed: Vector3
}

export const keepCamera = (target: Where, reach: number, placed: Vector3): KeptCamera => ({
  at: [target.x, target.y],
  reach,
  placed: placed.clone(),
})

export function putBack(kept: KeptCamera, target: Where, placed: Vector3) {
  ;[target.x, target.y] = kept.at
  placed.copyFrom(kept.placed)
}
