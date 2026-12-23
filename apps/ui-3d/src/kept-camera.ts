// What of the camera is kept when the view goes from the honeycomb to the boxes, and back.
import type { Vector3 } from '@pixi/3d'

interface Cam {
  zoom: number
  orthographicSize: number
}
interface Where {
  x: number
  y: number
}

export interface KeptCamera {
  at: [number, number]
  zoom: number
  /** Each view is framed with a size of its own. */
  size: number
  reach: number
  placed: Vector3
}

export const keepCamera = (
  camera: Cam,
  target: Where,
  reach: number,
  placed: Vector3,
): KeptCamera => ({
  at: [target.x, target.y],
  zoom: camera.zoom,
  size: camera.orthographicSize,
  reach,
  placed: placed.clone(),
})

export function putBack(kept: KeptCamera, camera: Cam, target: Where, placed: Vector3) {
  ;[target.x, target.y] = kept.at
  camera.zoom = kept.zoom
  camera.orthographicSize = kept.size
  placed.copyFrom(kept.placed)
}
