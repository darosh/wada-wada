// What is done to a patch, written as a scenario. The workspace tells of the edits and the session
// of what starts, stops and is muted, whoever did them: the user or an agent.
import { readMeta, tipsOf, type Edit } from '@wada-wada/graph'
import {
  formatPage,
  formatStep,
  type PageAction,
  type Pose,
  type Step,
  type UiAction,
} from '@wada-wada/scenario'
import { codeOf } from '../agent/layout.ts'
import { linesOf } from '../agent/snapshot.ts'
import fresh from '../example-new.js?raw'
import type { Workspace } from '../workspace.svelte.ts'

/** The newest entry: it may still change, and what it restarted is read when the next one comes. */
interface Pending {
  step: Step
  as?: string
  /** It is an edit made while the patch plays: `expect restart` follows it. */
  counted: boolean
}

/**
 * The code without the layout blocks, and the blank space that they leave at its end. The text of a
 * tip is only in the layout blocks, but it is no layout: it comes after the code.
 */
const plain = (code: string) => {
  const tips = tipsOf(code).map((t) => (t.event?.kind === 'tip' ? t.event.text : ''))
  return codeOf(code).trimEnd() + (tips.length ? `\n/*tips ${JSON.stringify(tips)}*/` : '')
}

/**
 * The step for a text typed in the layout blocks that only changed the text of one tip, and nothing
 * for any other change. The text has to be a word of a scenario.
 */
function tipStep(before: string, after: string): Step | undefined {
  const was = readMeta(before).meta
  const now = readMeta(after).meta
  if (!was?.tips || !now?.tips || codeOf(before) !== codeOf(after)) return
  const changed = Object.keys(now.tips).filter((n) => was.tips![n]?.text !== now.tips![n]?.text)
  if (changed.length !== 1) return
  const [name] = changed
  const text = now.tips[name!]!.text
  if (text === undefined || /["\r\n]/.test(text) || !was.tips[name!]) return
  // nothing else may differ: the block as it was, with this text, is the block as it is
  const same = { ...was, tips: { ...was.tips, [name!]: { ...was.tips[name!], text } } }
  if (JSON.stringify(same) !== JSON.stringify(now)) return
  return { action: 'setTip', node: `tip:${name}`, text }
}

/**
 * The step that makes `after` of `before`: the lines that changed, as `setLines`, or the whole text
 * as `setSource` when it is not one run of lines that a `setLines` can tell (or there is a line
 * `end` in it, which would end the body).
 */
export function sourceStep(before: string, after: string): Step {
  const whole: Step = { action: 'setSource', code: after }
  const was = codeOf(before)
  const now = codeOf(after)
  if (was === now) return whole
  const a = linesOf(was)
  const b = linesOf(now)
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a.at(-1 - tail) === b.at(-1 - tail))
    tail++
  // one blank line is no body: a line of the text around it goes with it
  while (b.length - head - tail === 1 && b[head] === '' && (head > 0 || tail > 0)) {
    if (head > 0) head--
    else tail--
  }
  const lines = b.slice(head, b.length - tail)
  if (lines.some((line) => line.trim() === 'end')) return whole
  const step: Step = {
    action: 'setLines',
    from: head + 1,
    to: a.length - tail,
    code: lines.length ? `${lines.join('\n')}\n` : '',
  }
  // what a replay makes of it, as `setLines` does
  const text = (step.code as string).replace(/\n$/, '')
  const next = [...a.slice(0, head), ...(text === '' ? [] : [text]), ...a.slice(a.length - tail)]
  const made = next.join('\n') + (was.endsWith('\n') ? '\n' : '')
  return made === now ? step : whole
}

/** A number of a pose to the thousandth: enough for a camera, short in a line. */
const round = (n: number) => Math.round(n * 1000) / 1000

type Fields = Extract<Edit, { type: 'setParam' }>

export class Recorder {
  #recording = false
  /** A recording is going on. */
  get recording() {
    return this.#recording
  }
  /** Is told when a recording starts and ends, whoever asked for it. */
  changed?: (recording: boolean) => void
  /** Is told when the text of the recording that goes on is not what it was. */
  grown?: () => void
  #lines: string[] = []
  #pending: Pending | undefined
  /** The code as the lines so far make it, without the layout blocks. */
  #last = ''
  /** The same, as it was written, with the layout blocks. */
  #lastCode = ''
  /** The code before each recorded edit, for `undo`. */
  #before: string[] = []
  /** The restarts of the session when the last `run` step was. */
  #baseline = 0
  /** The count of the last `expect restart`, to say why when it grew. */
  #counted = 0
  /** The alias of each node that the recording added. */
  #aliases = new Map<string, string>()
  #used = new Set<string>()
  /** Nothing was done yet: the recording has only what was there when it started. */
  #untouched = false
  /** Whether the code is shown: known also while nothing is recorded. */
  #editor = false
  /** The theme and whether the info is shown, known also while nothing is recorded. */
  #theme: string | undefined
  #info: boolean | undefined
  #debug: boolean | undefined
  /** The shots of this recording: they are named by their number. */
  #shots = 0

  readonly #w: Workspace

  constructor(w: Workspace) {
    this.#w = w
  }

  /** Starts a new recording, from what is there now: the source is not written, only what is done to it. */
  record() {
    const { session, code } = this.#w
    this.#recording = true
    this.changed?.(true)
    this.#lines = []
    this.#pending = undefined
    this.#before = []
    this.#counted = 0
    this.#aliases.clear()
    this.#used.clear()
    this.#last = plain(code)
    this.#lastCode = code
    if (session.playing) {
      this.#baseline = session.restarts
      this.#push({ action: 'run' })
    }
    for (const node of session.muted) this.#push({ action: 'mute', node, on: true })
    for (const node of session.soloed) this.#push({ action: 'solo', node, on: true })
    for (const node of session.bypassed) this.#push({ action: 'bypass', node, on: true })
    if (this.#editor) this.#line('open editor')
    this.#untouched = true
    this.#shots = 0
  }

  /** Ends the recording, and gives its text. */
  stop() {
    // text that was typed and not applied is what the document is now
    if (this.#recording) this.#catchUp(this.#w.code)
    this.#flush()
    this.#recording = false
    this.changed?.(false)
    return this.view()
  }

  /** The text of the recording that goes on, or of the last one. */
  view() {
    const lines = [...this.#lines, ...this.#render()]
    return lines.length ? `${lines.join('\n')}\n` : ''
  }

  edit(edit: Edit | undefined, before: string, after: string, added?: string) {
    if (!this.#recording) return
    this.#catchUp(before)
    const step = this.#stepOf(edit, before, after, added)
    if (!step) return
    this.#untouched = false
    if (this.#merges(step, !edit && codeOf(before) === codeOf(after))) this.#pending!.step = step
    else {
      this.#before.push(plain(before))
      this.#push(step, {
        as: step.action === 'add' ? this.#aliases.get(added!) : undefined,
        counted: this.#w.session.playing,
      })
    }
    this.#last = plain(after)
    this.#lastCode = after
  }

  undo(before: string, after: string) {
    if (!this.#recording) return
    this.#catchUp(before)
    const to = plain(after)
    if (plain(before) === to) return
    this.#untouched = false
    const counted = this.#w.session.playing
    if (this.#before.at(-1) === to) {
      this.#before.pop()
      this.#push({ action: 'undo' }, { counted })
    } else this.#push(sourceStep(before, after), { counted })
    this.#last = to
    this.#lastCode = after
  }

  /**
   * Another document was opened: an example by its name (`load example`), else a new file with its
   * text. What was there when the recording started is left out, if nothing was done with it.
   */
  loaded(code: string, example?: string) {
    if (!this.#recording) return
    if (this.#untouched) {
      this.#untouched = false
      this.#lines = this.#editor ? ['open editor'] : []
      this.#pending = undefined
    }
    if (example === undefined) {
      this.#push({ action: 'newFile' })
      // `newFile` makes this text by itself
      if (plain(code) !== plain(fresh)) this.#push({ action: 'setSource', code })
    } else this.#line(formatPage({ do: 'loadExample', name: example }))
    this.#last = plain(code)
    this.#lastCode = code
    this.#before = []
    this.#aliases.clear()
  }

  /** What starts, stops or is mixed. Called before a run is counted. */
  transport(step: Step) {
    if (!this.#recording) return
    // a load stops what plays by itself
    if (step.action !== 'stop') this.#untouched = false
    if (step.action === 'run') {
      this.#catchUp(this.#w.code)
      this.#push(step)
      this.#baseline = this.#w.session.restarts + 1
      this.#counted = 0
      return
    }
    this.#push({ ...step, ...(typeof step.node === 'string' && { node: this.#ref(step.node) }) })
  }

  /** The code was shown or hidden. */
  ui(action: UiAction) {
    const open = action === 'open editor'
    if (open === this.#editor) return
    this.#editor = open
    if (this.#recording) this.#line(action)
  }

  /** The theme was changed, or the camera or a shot is wanted: a line of the page, while recording. */
  page(action: PageAction) {
    if (action.do === 'theme') {
      if (action.name === this.#theme) return
      this.#theme = action.name
    }
    if (action.do === 'info') {
      if (action.show === this.#info) return
      this.#info = action.show
    }
    if (action.do === 'debug') {
      if (action.show === this.#debug) return
      this.#debug = action.show
    }
    if (!this.#recording) return
    this.#line(formatPage(this.#named(action)))
  }

  /** The action as a line has it: a shot with the name of its number, a selected node by its alias. */
  #named(action: PageAction): PageAction {
    if (action.do === 'screenshot')
      return { do: 'screenshot', name: action.name ?? `shot${++this.#shots}` }
    if (action.do === 'select' && action.node !== undefined)
      return { do: 'select', node: this.#ref(action.node) }
    return action
  }

  /** The camera as it is now, for the line `camera` (with `over`, a flight of that many ms); nothing if there is no camera. */
  camera(pose: Pose | undefined, over?: number) {
    if (!pose) return
    const [x, y, z, reach, tilt, yaw] = [
      pose.x,
      pose.y,
      pose.z,
      pose.reach,
      pose.tilt,
      pose.yaw,
    ].map(round)
    this.page({
      do: 'camera',
      pose: { x: x!, y: y!, z: z!, reach: reach!, tilt: tilt!, yaw: yaw! },
      ...(over !== undefined && { over }),
    })
  }

  /** Writes what was typed since the last entry, which no edit told of. */
  #catchUp(code: string) {
    if (plain(code) === this.#last) return
    this.#untouched = false
    this.#before.push(this.#last)
    this.#push(sourceStep(this.#lastCode, code))
    this.#last = plain(code)
    this.#lastCode = code
  }

  /** How a later line names a node: by its alias, if the recording added it. */
  #ref(id: string) {
    return this.#aliases.get(id) ?? id
  }

  #alias(id: string) {
    let alias = `$${id}`
    for (let n = 2; this.#used.has(alias); n++) alias = `$${id}_${n}`
    this.#used.add(alias)
    this.#aliases.set(id, alias)
  }

  /** The step that replays an edit, or nothing when the edit is not one to record. */
  #stepOf(edit: Edit | undefined, before: string, after: string, added?: string): Step | undefined {
    const whole = () => (plain(before) === plain(after) ? undefined : sourceStep(before, after))
    if (!edit) {
      const tip = tipStep(before, after)
      return tip ? { ...tip, node: this.#ref(tip.node as string) } : whole()
    }
    switch (edit.type) {
      case 'place':
      case 'move':
        return undefined
      case 'add':
        this.#alias(added!)
        return { action: 'add', nodeType: edit.nodeType }
      case 'connect':
        return {
          action: 'connect',
          from: this.#ref(edit.from),
          to: this.#ref(edit.to),
          ...(edit.param ? { param: edit.param } : {}),
        }
      case 'disconnect':
        return {
          action: 'disconnect',
          edge: edit.edge
            .split('>')
            .map((e) => this.#ref(e))
            .join('>'),
        }
      case 'delete': {
        const node = this.#ref(edit.node)
        this.#aliases.delete(edit.node)
        return { action: 'delete', node }
      }
      case 'setParam':
      case 'setProp': {
        const { type, node, ...rest } = edit as Fields
        return { action: type, node: this.#ref(node), ...rest }
      }
      case 'group':
        return { action: 'group', name: edit.name, members: edit.members.map((m) => this.#ref(m)) }
      case 'ungroup':
        return { action: 'ungroup', name: edit.name }
      default:
        return whole()
    }
  }

  /** A drag of one param is one step. */
  #merges(step: Step, blocksOnly = false) {
    const last = this.#pending?.step
    // typing in the layout blocks, such as the text of a tip, goes on as one step
    if (blocksOnly && step.action === 'setSource' && last?.action === 'setSource') return true
    if (step.action === 'setTip' && last?.action === 'setTip' && last.node === step.node)
      return true
    return (
      step.action === 'setParam' &&
      last?.action === 'setParam' &&
      last.node === step.node &&
      last.param === step.param
    )
  }

  #push(step: Step, { as, counted = false }: { as?: string; counted?: boolean } = {}) {
    this.#flush()
    this.#pending = { step, as, counted }
    this.grown?.()
  }

  /** A line that is no step: what is pending goes before it. */
  #line(line: string) {
    this.#flush()
    this.#lines.push(line)
    this.grown?.()
  }

  #flush() {
    this.#lines.push(...this.#render())
    if (this.#pending?.counted) this.#counted = this.#restarted()
    this.#pending = undefined
  }

  #restarted() {
    return this.#w.session.restarts - this.#baseline
  }

  /** The lines of the pending entry. */
  #render(): string[] {
    const pending = this.#pending
    if (!pending) return []
    let text: string
    try {
      text = formatStep(pending.step, pending.as)
    } catch (error) {
      return [`# not recorded: ${pending.step.action}: ${(error as Error).message}`]
    }
    if (!pending.counted) return [text]
    const count = this.#restarted()
    const why = count > this.#counted ? this.#w.session.restartReason.replace(/\s+/g, ' ') : ''
    return [text, `expect restart ${count}${why ? ` # ${why}` : ''}`]
  }
}
