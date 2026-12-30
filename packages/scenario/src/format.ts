// The inverse of `parse` for steps: a step as the lines of a scenario.
import type { PageAction, Step } from './types.ts'

const NUMBER_OR_BOOLEAN = /^(-?\d+(\.\d+)?|true|false)$/

/** A word of a line, quoted when it would not read back as it is. */
function word(value: unknown): string {
  // `parse` reads no exponent
  const text =
    typeof value === 'number'
      ? value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 })
      : String(value)
  if (text.includes('"') || /[\r\n]/.test(text))
    throw new Error(`a scenario cannot hold ", or a line break, in a word: ${text}`)
  return text === '' || /[ \t]/.test(text) || text.startsWith('#') ? `"${text}"` : text
}

/** The value of `setProp`: a text that looks like a number or a boolean is quoted, to stay a text. */
const value = (v: unknown) =>
  typeof v === 'string' && NUMBER_OR_BOOLEAN.test(v) ? `"${v}"` : word(v)

/** The fields of a step, in the order that its line has them. */
const WORDS: Record<string, (step: Step) => unknown[]> = {
  add: (s) => [s.nodeType],
  connect: (s) => [s.from, s.to, s.param],
  disconnect: (s) => [s.edge],
  setTip: (s) => [s.node, s.text],
  delete: (s) => [s.node],
  group: (s) => [s.name, ...(s.members as string[])],
  ungroup: (s) => [s.name],
  setParam: (s) => [s.node, s.param, s.value],
  move: (s) => [s.node, ...(s.cell as number[])],
  clip: (s) => [s.node, s.state],
  play: (s) => [s.instrument, s.note],
  setLines: (s) => [s.from, s.to],
  mute: (s) => [s.node, s.on ? 'on' : 'off'],
  bypass: (s) => [s.node, s.on ? 'on' : 'off'],
  solo: (s) => [s.node, s.on ? 'on' : 'off'],
}

/** The lines of a body, between the header and `end`. */
function body(code: string) {
  if (code === '') return []
  const lines = code.replace(/\n$/, '').split('\n')
  if (lines.some((line) => line.trim() === 'end'))
    throw new Error("a line 'end' in the code would end the body of the step")
  return lines
}

/** A step as a line, or as the header, body and `end` of `setSource` and `setLines`. */
export function formatStep(step: Step, as?: string): string {
  const words = WORDS[step.action]?.(step) ?? []
  const head = [
    step.action,
    ...words.filter((w) => w !== undefined).map(word),
    ...(step.action === 'setProp' ? [word(step.node), word(step.prop), value(step.value)] : []),
    ...(as === undefined ? [] : ['as', word(as)]),
  ].join(' ')
  if (step.action !== 'setSource' && step.action !== 'setLines') return head
  return [head, ...body(step.code as string), 'end'].join('\n')
}

/** A command of the page as a line. */
export function formatPage(action: PageAction): string {
  if (action.do === 'theme') return `theme ${word(action.name)}`
  if (
    action.do === 'hud' ||
    action.do === 'info' ||
    action.do === 'debug' ||
    action.do === 'flow' ||
    action.do === 'fps'
  )
    return `${action.show ? 'show' : 'hide'} ${action.do}`
  if (action.do === 'select')
    return `select ${action.node === undefined ? 'none' : word(action.node)}`
  if (action.do === 'loadExample') return `load example ${word(action.name)}`
  if (action.do === 'record') return `record ${action.mode}`
  if (action.do === 'screenshot')
    return action.name === undefined ? 'screenshot' : `screenshot ${word(action.name)}`
  const { x, y, z, reach, tilt, yaw } = action.pose
  const over = action.over === undefined ? '' : ` over ${action.over}`
  return `camera ${[x, y, z, reach, tilt, yaw].map(word).join(' ')}${over}`
}
