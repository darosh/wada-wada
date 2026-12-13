/* oxlint-disable unicorn/consistent-function-scoping -- `libraries` is sent to the iframe as text, so its helpers have to stay inside it */
// Special handling for code that builds its graph inside a library. Like
// `frame`, it is sent into the iframe as source text, so the function must not
// use anything declared outside of it (types are fine).
// Native methods are replaced on purpose, and called with `this`.
/* oxlint-disable typescript/unbound-method */
import type { ReportNode, ReportPart } from '@wada-wada/graph'

export interface Host {
  nodeOf(audioNode: AudioNode): ReportNode | undefined
  /** Forgets a context and everything made in it. Closing it is up to the caller. */
  retire(context: BaseAudioContext): void
  changed(): void
}

/** An object of a library that the code holds, such as a synth. */
export interface Owner {
  site?: number
  type: string
}

export function libraries(host: Host) {
  const global = window as any
  // enough frames to tell apart the places inside a library
  ;(Error as { stackTraceLimit?: number }).stackTraceLimit = 100
  const stacks = new Map<string, number>()
  const roots: (Owner & { ref: WeakRef<object> })[] = []
  const known = new WeakSet<object>()
  /** `outside` is how deep the stack was when the owner's method was called. */
  const owners: { owner: Owner; outside: number }[] = []
  const frames = () => new Error().stack!.split('\n').slice(1)
  let tone: any // the library as it was loaded

  /** A number for the place in library code that is making a node, if any. */
  const path = () => {
    // inside an owner's method, who called it makes no difference
    const all = frames()
    const outside = owners.at(-1)?.outside ?? 0
    const inside = all.slice(0, all.length - outside).filter((line) => line.includes('https://'))
    // Tone makes all nodes in a few places, so it takes the whole way there. For
    // other libraries that would split a voice by what happened to schedule it.
    const found = (tone ? inside : inside.slice(0, 1)).join('\n')
    if (!found) return undefined
    if (!stacks.has(found)) stacks.set(found, stacks.size + 1)
    return stacks.get(found)
  }

  // parts such as a Param are not audio nodes of Tone, but look like its objects
  const isPart = (value: any): value is { name: string } =>
    typeof value.dispose === 'function' && typeof value.name === 'string'

  /** Tone objects hold their parts and Web Audio nodes in properties: name nodes after them. */
  const label = ({ ref, site, type }: (typeof roots)[number]) => {
    const root = ref.deref()
    if (!root) return
    const seen = new Set<unknown>([root])
    // breadth first, so a node gets its shortest name
    const queue: { object: object; steps: ReportPart['steps'] }[] = [{ object: root, steps: [] }]
    for (const { object, steps } of queue) {
      for (const [property, value] of Object.entries(object)) {
        if (!value || typeof value !== 'object' || seen.has(value)) continue
        if (property === 'context' || property === '_context') continue
        seen.add(value)
        const name = property.replace(/^_/, '')
        if (value instanceof AudioNode) {
          const node = host.nodeOf(value)
          if (!node || node.part) continue
          // a Gain or Param is one node to the user, so it takes the object's name
          const holder = steps.at(-1)
          const wraps = holder && (holder.type === 'Gain' || holder.type === 'Param')
          node.part = wraps
            ? { site, root: type, steps: steps.slice(0, -1), name: holder.name }
            : { site, root: type, steps, name }
          host.changed()
        } else if (Array.isArray(value)) {
          queue.push({ object: value, steps: [...steps, { name, type: 'Array' }] })
        } else if (isPart(value)) {
          const step = { name, type: value.name }
          queue.push({ object: value, steps: [...steps, step] })
        }
      }
    }
  }

  /** Nodes made while one of these methods runs, such as for a note, belong to the object. */
  const own = (object: any, owner: Owner) => {
    const names = new Set<string>()
    for (let p = Object.getPrototypeOf(object); p; p = Object.getPrototypeOf(p))
      for (const name of Object.getOwnPropertyNames(p))
        if (/^(trigger|start$|restart$)/.test(name)) names.add(name)
    for (const name of names) {
      const method = object[name]
      if (typeof method !== 'function') continue
      object[name] = function (this: unknown, ...args: unknown[]) {
        // less the frame of `frames` and of this wrapper
        owners.push({ owner, outside: frames().length - 1 })
        try {
          return method.apply(this, args)
        } finally {
          owners.pop()
        }
      }
    }
  }

  const add = (object: unknown, site: number | undefined) => {
    if (!tone || !(object instanceof tone.ToneAudioNode) || known.has(object as object)) return
    const found = object as { name: string }
    known.add(found)
    const root = { site, type: found.name, ref: new WeakRef(found) }
    roots.push(root)
    own(found, root)
    label(root)
    // Parts such as a worklet load later. Hold on to the object until then, also
    // when the code does not: `synth.connect(new Tone.Freeverb())`.
    window.setTimeout(() => found && label(root), 3000)
  }

  // Tone.js normally wraps the context in a polyfill, which adds helper nodes and
  // test nodes of its own. Give it a plain one before the code uses it.
  const adaptTone = () => {
    const loaded = global.Tone
    if (tone || !loaded?.setContext || !loaded.ToneAudioNode) return
    tone = loaded
    const previous = tone.getContext()
    const context = new global.AudioContext()
    tone.setContext(context)
    const wrapped = previous.rawContext
    host.retire(wrapped._nativeContext ?? wrapped._nativeAudioContext)
    try {
      previous.dispose()
    } catch {
      // it is no longer used either way
    }

    // these were read from the old context when the library loaded
    const current: Record<string, unknown> = {
      Transport: tone.getTransport(),
      Destination: tone.getDestination(),
      Master: tone.getDestination(),
      Listener: tone.getListener(),
      Draw: tone.getDraw(),
      context: tone.getContext(),
      setContext: (...args: unknown[]) => {
        const ours = tone.getContext()
        tone.setContext(...args)
        if (ours.rawContext !== context) return
        host.retire(context) // the code brought its own
        ours.dispose()
      },
    }
    const copy = {}
    for (const name of Object.keys(tone))
      Object.defineProperty(copy, name, {
        enumerable: true,
        get: () => (name in current ? current[name] : tone[name]),
      })
    global.Tone = copy
    add(current.Destination, undefined)
  }

  return {
    /** Before every traced piece of code, and once the imports are done. */
    prepare: adaptTone,
    /** The result of a traced piece of code. */
    result: add,
    /** What is special about a node being made right now. */
    creating: () => ({ path: path(), owner: owners.at(-1)?.owner }),
    /** Names what has appeared since, such as a worklet that loaded late. */
    label: () => {
      for (const root of roots) label(root)
    },
  }
}
