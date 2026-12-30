import type { Command, Expectation, ParseError, Pose, Scenario, Step } from './types.ts'

interface Token {
  text: string
  quoted: boolean
}

/** The words of a line: quotes keep spaces, and a `#` that starts a word begins a comment. */
function tokenize(line: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < line.length) {
    const c = line[i]!
    if (c === ' ' || c === '\t') {
      i++
    } else if (c === '#') {
      break
    } else if (c === '"') {
      const end = line.indexOf('"', i + 1)
      if (end < 0) throw new Error('a quote is not closed')
      tokens.push({ text: line.slice(i + 1, end), quoted: true })
      i = end + 1
    } else {
      let j = i
      while (j < line.length && line[j] !== ' ' && line[j] !== '\t') j++
      tokens.push({ text: line.slice(i, j), quoted: false })
      i = j
    }
  }
  return tokens
}

const NUMBER = /^-?\d+(\.\d+)?$/

/** A number, a boolean, a quoted string, or a bare word. */
function value(t: Token): string | number | boolean {
  if (t.quoted) return t.text
  if (NUMBER.test(t.text)) return Number(t.text)
  if (t.text === 'true') return true
  if (t.text === 'false') return false
  return t.text
}

function number(t: Token | undefined, what: string): number {
  if (!t || t.quoted || !NUMBER.test(t.text)) throw new Error(`${what} is not a number`)
  return Number(t.text)
}

function positive(t: Token | undefined, what: string): number {
  const n = number(t, what)
  if (!(n > 0)) throw new Error(`${what} must be above 0`)
  return n
}

/** The fields of the steps that are plain words, in order; `?` is optional, `...` takes the rest. */
const FIELDS: Record<string, string[]> = {
  add: ['nodeType'],
  connect: ['from', 'to', 'param?'],
  disconnect: ['edge'],
  setTip: ['node', 'text'],
  delete: ['node'],
  ungroup: ['name'],
  group: ['name', 'members...'],
  newFile: [],
  undo: [],
  run: [],
  stop: [],
}

/** The verbs with their fields typed by hand. */
const TYPED = new Set([
  'setParam',
  'setProp',
  'move',
  'mute',
  'bypass',
  'solo',
  'clip',
  'play',
  'setLines',
  'setSource',
])

/** The verbs that are followed by a body up to a line `end`. */
const BODY = new Set(['setLines', 'setSource'])

function plain(verb: string, args: Token[]): Step {
  const step: Step = { action: verb }
  const names = FIELDS[verb]!
  const required = names.filter((n) => !n.endsWith('?') && !n.endsWith('...')).length
  const rest = names.at(-1)?.endsWith('...')
  const max = rest ? Infinity : names.length
  if (args.length < required || args.length > max)
    throw new Error(`${verb} takes ${names.join(' ')}`)
  for (const [i, name] of names.entries()) {
    if (name.endsWith('...')) step[name.slice(0, -3)] = args.slice(i).map((t) => t.text)
    else if (args[i] !== undefined) step[name.replace('?', '')] = args[i]!.text
  }
  return step
}

function typed(verb: string, args: Token[]): Step {
  const need = (min: number, max: number, usage: string) => {
    if (args.length < min || args.length > max) throw new Error(`${verb} takes ${usage}`)
  }
  switch (verb) {
    case 'setParam':
      need(3, 3, 'node param value')
      return {
        action: verb,
        node: args[0]!.text,
        param: args[1]!.text,
        value: number(args[2], 'the value'),
      }
    case 'setProp':
      need(3, 3, 'node prop value')
      return { action: verb, node: args[0]!.text, prop: args[1]!.text, value: value(args[2]!) }
    case 'move': {
      need(3, 4, 'node q r [floor]')
      const cell = args.slice(1).map((t) => number(t, 'a cell number'))
      return { action: verb, node: args[0]!.text, cell }
    }
    case 'mute':
    case 'bypass':
    case 'solo': {
      need(2, 2, 'node on|off')
      const on = args[1]!.text
      if (on !== 'on' && on !== 'off') throw new Error(`${verb} takes on or off`)
      return { action: verb, node: args[0]!.text, on: on === 'on' }
    }
    case 'clip': {
      need(2, 2, 'node start|stop')
      const state = args[1]!.text
      if (state !== 'start' && state !== 'stop') throw new Error('clip takes start or stop')
      return { action: verb, node: args[0]!.text, state }
    }
    case 'play': {
      need(1, 2, 'instrument [note]')
      const step: Step = { action: verb, instrument: args[0]!.text }
      if (args[1]) step.note = number(args[1], 'the note')
      return step
    }
    case 'setLines':
      need(2, 2, 'from to')
      return { action: verb, from: number(args[0], 'from'), to: number(args[1], 'to') }
    default:
      need(0, 0, 'no fields')
      return { action: verb }
  }
}

const OPS = new Set(['=', '<', '>'])

const usage = (text: string) => new Error(`expect ${text}`)

type ExpectParser = (args: Token[]) => Expectation

const word = (args: Token[], i: number) => args[i]?.text ?? ''

/** How each `expect <what>` line is read; `args` are the words after `expect`. */
const EXPECTATIONS: Record<string, ExpectParser> = {
  restart(args) {
    if (args.length !== 2) throw usage('restart <n>')
    return { kind: 'restart', n: number(args[1], 'n') }
  },
  pending(args) {
    const is = word(args, 1)
    if (args.length !== 2 || (is !== 'true' && is !== 'false')) throw usage('pending true|false')
    return { kind: 'pending', pending: is === 'true' }
  },
  no(args) {
    const kind = word(args, 1)
    if ((kind !== 'node' && kind !== 'edge') || args.length !== 3)
      throw usage('no node <id> or no edge <from>><to>')
    return { kind, id: word(args, 2), absent: true }
  },
  node(args) {
    if (args.length === 2) return { kind: 'node', id: word(args, 1) }
    if (args.length === 4 && word(args, 2) === 'type')
      return { kind: 'node', id: word(args, 1), type: word(args, 3) }
    throw usage('node <id> [type <T>]')
  },
  edge(args) {
    if (args.length !== 2) throw usage('edge <from>><to>')
    return { kind: 'edge', id: word(args, 1) }
  },
  muted: (args) => mix('muted', args),
  soloed: (args) => mix('soloed', args),
  bypassed: (args) => mix('bypassed', args),
  param(args) {
    if (args.length !== 5 || !OPS.has(word(args, 3)))
      throw usage('param <node> <param> =|<|> <value>')
    return {
      kind: 'param',
      node: word(args, 1),
      param: word(args, 2),
      op: word(args, 3) as '=' | '<' | '>',
      value: number(args[4], 'the value'),
    }
  },
  code(args) {
    const how = word(args, 1)
    if ((how !== 'contains' && how !== 'lacks') || args.length < 3)
      throw usage('code contains|lacks <text>')
    return {
      kind: 'code',
      text: args
        .slice(2)
        .map((t) => t.text)
        .join(' '),
      absent: how === 'lacks',
    }
  },
  check(args) {
    if (args.length !== 2) throw usage('check clean|<code>')
    const what = word(args, 1)
    return what === 'clean'
      ? { kind: 'check', clean: true }
      : { kind: 'check', clean: false, code: what }
  },
  peak: (args) => level('peak', args),
  rms: (args) => level('rms', args),
  error(args) {
    if (args.length !== 2) throw usage('error <code>')
    return { kind: 'error', code: word(args, 1) }
  },
}

function mix(what: 'muted' | 'soloed' | 'bypassed', args: Token[]): Expectation {
  const on = word(args, 2)
  if (args.length !== 3 || (on !== 'on' && on !== 'off')) throw usage(`${what} <node> on|off`)
  return { kind: 'mix', what, node: word(args, 1), on: on === 'on' }
}

function level(what: 'peak' | 'rms', args: Token[]): Expectation {
  const op = word(args, 1)
  if (args.length !== 3 || (op !== '<' && op !== '>')) throw usage(`${what} <|> <value>`)
  return { kind: 'level', what, op, value: number(args[2], 'the value') }
}

function expectation(args: Token[]): Expectation {
  const parser = EXPECTATIONS[word(args, 0)]
  if (!parser) throw new Error(`expect what? '${word(args, 0)}'`)
  return parser(args)
}

const POSE = ['x', 'y', 'z', 'reach', 'tilt', 'yaw'] as const

/** The commands of the page that are no editor: the theme, the camera, a shot, an example. */
function pageCommand(line: number, verb: string, args: Token[]): Command | undefined {
  if (verb === 'theme') {
    if (args.length !== 1) throw new Error('theme takes a name')
    return { line, kind: 'page', action: { do: 'theme', name: args[0]!.text } }
  }
  if (verb === 'camera') {
    const flying = args.length === POSE.length + 2 && args[POSE.length]?.text === 'over'
    if (args.length !== POSE.length && !flying)
      throw new Error(`camera takes ${POSE.join(' ')}, and then over a number of ms`)
    const pose = Object.fromEntries(
      POSE.map((name, i) => [name, number(args[i], `camera ${name}`)]),
    )
    const action = { do: 'camera' as const, pose: pose as unknown as Pose }
    return {
      line,
      kind: 'page',
      action: flying ? { ...action, over: positive(args[POSE.length + 1], 'the time') } : action,
    }
  }
  if (verb === 'record') {
    const mode = args[0]?.text
    if (args.length !== 1 || (mode !== 'audio' && mode !== 'video' && mode !== 'stop'))
      throw new Error('record takes audio, video or stop')
    return { line, kind: 'page', action: { do: 'record', mode } }
  }
  if (verb === 'screenshot') {
    if (args.length > 1) throw new Error('screenshot takes a name, or none')
    return {
      line,
      kind: 'page',
      action: { do: 'screenshot', ...(args[0] ? { name: args[0].text } : {}) },
    }
  }
  return panelCommand(line, verb, args)
}

/** The page commands about what is shown: panels, the selection, an example. */
function panelCommand(line: number, verb: string, args: Token[]): Command | undefined {
  if (verb === 'show' || verb === 'hide') {
    const what = args[0]?.text
    if (
      args.length !== 1 ||
      (what !== 'hud' && what !== 'info' && what !== 'debug' && what !== 'flow' && what !== 'fps')
    )
      throw new Error(`${verb} takes hud, info, debug, flow or fps`)
    return { line, kind: 'page', action: { do: what, show: verb === 'show' } }
  }
  if (verb === 'select') {
    if (args.length !== 1) throw new Error('select takes a node, or none')
    const node = args[0]!.text
    return { line, kind: 'page', action: { do: 'select', ...(node === 'none' ? {} : { node }) } }
  }
  if (verb === 'load') {
    if (args.length !== 2 || args[0]!.text !== 'example')
      throw new Error('load takes example and a name')
    return { line, kind: 'page', action: { do: 'loadExample', name: args[1]!.text } }
  }
}

/** The commands that are no step: waiting, speed, the page, counting, expecting. */
function control(line: number, verb: string, args: Token[]): Command | undefined {
  if (verb === 'wait') {
    if (args.length !== 1) throw new Error('wait takes a number of ms')
    return { line, kind: 'wait', ms: positive(args[0], 'the time') }
  }
  if (verb === 'speed') {
    if (args.length !== 1) throw new Error('speed takes a factor')
    return { line, kind: 'speed', factor: positive(args[0], 'the factor') }
  }
  if (verb === 'open' || verb === 'close') {
    const action = `${verb} ${args[0]?.text ?? ''}`
    if (args.length !== 1 || (action !== 'open editor' && action !== 'close editor'))
      throw new Error(`${verb} takes editor`)
    return { line, kind: 'ui', action }
  }
  const page = pageCommand(line, verb, args)
  if (page) return page
  if (verb === 'reset') {
    if (args.length !== 1 || args[0]!.text !== 'restart') throw new Error('reset takes restart')
    return { line, kind: 'reset' }
  }
  if (verb === 'expect') return { line, kind: 'expect', expect: expectation(args) }
  return undefined
}

function command(line: number, tokens: Token[]): Command {
  let [head, ...args] = tokens as [Token, ...Token[]]
  let trying = false
  if (head.text === 'try') {
    trying = true
    ;[head, ...args] = args as [Token, ...Token[]]
    if (!head) throw new Error('try what?')
  }
  const verb = head.text
  const other = trying ? undefined : control(line, verb, args)
  if (other) return other
  let as: string | undefined
  if (verb === 'add' && args.length >= 2 && args.at(-2)!.text === 'as') {
    as = args.at(-1)!.text
    args = args.slice(0, -2)
  }
  if (!(verb in FIELDS) && !TYPED.has(verb)) throw new Error(`unknown verb '${verb}'`)
  const step = verb in FIELDS ? plain(verb, args) : typed(verb, args)
  return { line, kind: 'step', step, ...(as === undefined ? {} : { as }), try: trying }
}

export function parse(
  text: string,
): { ok: true; scenario: Scenario } | { ok: false; errors: ParseError[] } {
  const lines = text.split(/\r?\n/)
  const commands: Command[] = []
  const errors: ParseError[] = []
  const aliases = new Set<string>()
  for (let i = 0; i < lines.length; i++) {
    const number = i + 1
    try {
      const tokens = tokenize(lines[i]!)
      if (!tokens.length) continue
      const parsed = command(number, tokens)
      if (parsed.kind === 'step' && BODY.has(parsed.step.action)) {
        const body: string[] = []
        let ended = false
        for (i++; i < lines.length; i++) {
          if (lines[i]!.trim() === 'end') {
            ended = true
            break
          }
          body.push(lines[i]!)
        }
        if (!ended) throw new Error(`${parsed.step.action} has no 'end' line`)
        parsed.step.code = body.length ? body.join('\n') + '\n' : ''
      }
      if (parsed.kind === 'step' && parsed.as !== undefined) {
        if (aliases.has(parsed.as)) throw new Error(`the alias '${parsed.as}' is already bound`)
        aliases.add(parsed.as)
      }
      commands.push(parsed)
    } catch (error) {
      errors.push({ line: number, message: (error as Error).message })
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, scenario: { commands } }
}
