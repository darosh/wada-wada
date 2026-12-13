// How close to the camera things are drawn.

/**
 * Depth is told apart the worse, the closer the near plane is: it is put as far as it
 * can be without cutting what is `nearest`, which is a quarter of the way to it.
 */
export const nearFor = (nearest: number) =>
  Number.isFinite(nearest) ? Math.max(0.1, nearest / 4) : 0.1
