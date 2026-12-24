/** The name of the file, shown briefly in the corner after a load. */
export class NameFlash {
  text = $state('')
  /** Counts the loads, so that a new one starts the fade again. */
  count = $state(0)
  #timer: ReturnType<typeof setTimeout> | undefined

  show(text: string) {
    clearTimeout(this.#timer)
    this.text = text
    this.count++
    this.#timer = setTimeout(() => (this.text = ''), 2500)
  }
}
