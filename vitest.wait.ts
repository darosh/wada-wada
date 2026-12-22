// Waiting for what a test needs, not for as long as it took on the machine of the author.
// An animation or a load takes the time that the machine gives it, so a `sleep` of the
// time that it took once is a guess that fails on a busy one.

/** The next frame. */
const frame = () => new Promise<void>((done) => requestAnimationFrame(() => done()))

/**
 * Waits until `read` has given the same for `frames` frames in a row: the camera has come
 * to rest, the nodes have found their places. Fails after `timeout` ms if it never does.
 */
export async function settled<T>(read: () => T, { frames = 8, timeout = 20_000 } = {}) {
  const started = performance.now()
  let last = JSON.stringify(read())
  let same = 0
  while (same < frames) {
    if (performance.now() - started > timeout) throw new Error(`not at rest after ${timeout} ms`)
    await frame()
    const now = JSON.stringify(read())
    same = now === last ? same + 1 : 0
    last = now
  }
}
