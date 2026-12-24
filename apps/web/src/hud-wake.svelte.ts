/**
 * The buttons and the frame rate are there, until the user has done nothing for a while. A scenario
 * can pin them shown or hidden, whatever the user does or does not.
 */
export class HudWake {
  #awake = $state(true)
  #pin = $state<boolean | undefined>()
  #timer: ReturnType<typeof setTimeout> | undefined

  get awake() {
    return this.#pin ?? this.#awake
  }

  /** Shown (true) or hidden (false) until it is let go (undefined), which brings back the timeout. */
  pinTo = (shown: boolean | undefined) => {
    this.#pin = shown
  }

  /** Anything the user does: the buttons stay for 4 seconds more. */
  wake = () => {
    this.#awake = true
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => (this.#awake = false), 4000)
  }

  /** What is over the picture goes at once, and comes back with the next thing that the user does. */
  hush = () => {
    clearTimeout(this.#timer)
    this.#awake = false
  }

  stop = () => clearTimeout(this.#timer)
}
