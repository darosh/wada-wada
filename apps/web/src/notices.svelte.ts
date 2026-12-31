/** What is told in the corner: for 2 seconds at least, and until the user does something. */
export class Notices {
  text = $state('')
  /** A message that was said just before `text`, in the same moment. */
  earlier = $state('')
  #timer: ReturnType<typeof setTimeout> | undefined
  #age: 'new' | 'armed' | 'old' = 'new'
  #touched = false

  say(text: string) {
    clearTimeout(this.#timer)
    // said in the same moment: both are shown, the older above
    this.earlier = this.#age === 'new' ? this.text : ''
    this.text = text
    this.#age = 'new'
    this.#touched = false
    // the click or key that caused the message is not the user's answer to it
    setTimeout(() => this.#age === 'new' && (this.#age = 'armed'))
    this.#timer = setTimeout(() => {
      this.#age = 'old'
      if (this.#touched) this.text = this.earlier = ''
    }, 2000)
  }

  /** Any key or press of the pointer. */
  touch() {
    if (!this.text || this.#age === 'new') return
    if (this.#age === 'old') this.text = this.earlier = ''
    else this.#touched = true
  }
}
