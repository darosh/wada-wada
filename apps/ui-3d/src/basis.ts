// Which way the camera is turned.
import type { Vec3 } from './line.ts'

/** The right and up directions of the camera, in the world. */
export interface Basis {
  right: Vec3
  up: Vec3
}

/** The right and up directions of a camera that is turned like this. */
export function basis({ x, y, z, w }: { x: number; y: number; z: number; w: number }): Basis {
  const right: Vec3 = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)]
  const up: Vec3 = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)]
  return { right, up }
}
