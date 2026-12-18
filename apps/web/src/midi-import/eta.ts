// How long a stage has still to run, from how far it is and how long it took.

/** Under this much work time the guess is not worth showing. */
const MIN_ELAPSED_MS = 1000

/** Milliseconds left, or nothing while it is too early to say. */
export function eta(done: number, total: number, elapsedMs: number): number | undefined {
  if (done <= 0 || elapsedMs < MIN_ELAPSED_MS) return undefined
  if (done >= total) return 0
  return (elapsedMs * (total - done)) / done
}

/** `4 s`, `1 min 5 s`: for a person. */
export function duration(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} s`
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}
