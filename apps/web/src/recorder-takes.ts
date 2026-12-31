// The takes that recorders of the code finish: each is saved as a FLAC file, as it is heard (no fade: the take is the exact
// frames that the code asked for, and a fade would change the first hit).
import type { TakeEvent } from '@wada-wada/sandbox'
import { save } from './capture.ts'
import { encodeFlac } from './flac.ts'

/** Takes of one name that end within this many ms get a number. */
const SAME = 1000

export class RecorderTakes {
  #name: () => string
  #say: (text: string) => void
  /** When each file name was last given, in ms. */
  #given = new Map<string, number>()

  /** `name` is the name of the patch, which the file starts with. */
  constructor(name: () => string, say: (text: string) => void) {
    this.#name = name
    this.#say = say
  }

  add(take: Pick<TakeEvent, 'name' | 'rate' | 'frames' | 'blocks'>) {
    if (!take.frames) return this.#say(`empty take "${take.name}"`)
    const base = `${this.#name().replace(/\.\w+$/, '')}-${take.name}`
    const now = performance.now()
    let name = base
    for (let n = 2; now - (this.#given.get(name) ?? -Infinity) < SAME; n++) name = `${base}-${n}`
    this.#given.set(name, now)
    this.#say(`saved ${save(encodeFlac(take.blocks, take.rate), 'flac', name)}`)
  }
}
