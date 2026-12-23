// Work that is done in steps, so that what runs it can stop between two and let a picture be drawn.

/** Steps of work: each `yield` is a place to stop at. */
export type Steps<T = void> = Generator<void, T, void>

/** Runs steps to the end at once, for what does not mind the wait. */
export function finish<T>(steps: Steps<T>): T {
  for (;;) {
    const next = steps.next()
    if (next.done) return next.value
  }
}
