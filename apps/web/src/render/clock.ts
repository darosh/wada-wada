// The time of a render: the scenario waits on it, and the frame loop moves it. A `wait` is not a timer of the browser.

/** A scenario's `sleep`, and the loop that lets it go on at the frame that it is due. */
export class RenderClock {
  /** The time of the frame that is made, in seconds. */
  now = 0
  #sleepers: { due: number; resolve: () => void }[] = []
  #onSleep: (() => void) | undefined
  #finished = false
  #over: (() => void) | undefined
  #ended = new Promise<void>((resolve) => (this.#over = resolve))

  /** A wait of the scenario: goes on when the render is at `ms` from now. */
  sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      // a render that is over does not wait: what is left of the scenario goes through
      if (this.#finished) return resolve()
      this.#sleepers.push({ due: this.now + ms / 1000, resolve })
      this.#onSleep?.()
    })

  /**
   * Moves to the time of a frame. What was waiting for it goes on, and this waits until the scenario waits again or is over, so that
   * what it does at this frame is done before the frame is drawn.
   */
  async tick(time: number) {
    this.now = time
    const due = this.#sleepers.filter((sleeper) => sleeper.due <= time + 1e-9)
    if (!due.length) return
    this.#sleepers = this.#sleepers.filter((sleeper) => !due.includes(sleeper))
    const quiet = new Promise<void>((resolve) => (this.#onSleep = resolve))
    for (const sleeper of due) sleeper.resolve()
    await Promise.race([quiet, this.#ended])
    this.#onSleep = undefined
  }

  /** The render is over: what waits goes on, and nothing waits after. */
  finish() {
    this.#finished = true
    this.#over?.()
    for (const sleeper of this.#sleepers.splice(0)) sleeper.resolve()
  }
}
