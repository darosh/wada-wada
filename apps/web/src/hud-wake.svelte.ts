/** The buttons and the frame rate are there, until the user has done nothing for a while. */
export class HudWake {
  awake = $state(true)
  #timer: ReturnType<typeof setTimeout> | undefined

  /** Anything the user does: the buttons stay for 4 seconds more. */
  wake = () => {
    this.awake = true
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => (this.awake = false), 4000)
  }

  /** What is over the picture goes at once, and comes back with the next thing that the user does. */
  hush = () => {
    clearTimeout(this.#timer)
    this.awake = false
  }

  stop = () => clearTimeout(this.#timer)
}
