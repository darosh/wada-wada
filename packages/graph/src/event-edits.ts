// Edits of instruments, sequences and keyboards. See events.ts for what they are.
// Keyboards are only in the metadata block, so editing them needs no new run.
import { libraryOf } from '@wada-wada/runtime/specifiers'
import type { Change } from './changes.ts'
import type { Edit } from './edit.ts'
import { clipSites, type ClipSite, sliderId } from './events.ts'
import { instrumentsOf, type Instrument } from './instruments.ts'
import {
  KEYBOARD_SPAN,
  KEYBOARD_PITCH,
  KEYBOARD_RANGE,
  MIDI_CHANNELS,
  MIDI_OUT_CHANNEL,
  MIDI_OUT_PREFIX,
  KEYBOARD_PREFIX,
  JIG_PREFIX,
  PAD_PREFIX,
  isNodeEntry,
  TIP_TEXT,
  playedBy,
  readMeta,
  SLIDER_PREFIX,
  sliderRange,
} from './meta.ts'
import { followSites } from './followers.ts'
import { eventTypes, isEventNode, type Graph, type GraphEdge, type GraphNode } from './model.ts'
import { transportsOf } from './transports.ts'
import { parseProgram, type AnyNode, type Program } from './program.ts'
import { deleteEvent } from './event-deletes.ts'
import { inlineTipsOf, isInlineName } from './inline-tips.ts'
import { entryOf, instrumentOf, nameOf, replaying } from './event-names.ts'
import { append, arrange, audioContext, refuse, remove } from './text.ts'
import { splitFiles } from './files.ts'
import { variableSlidersOf } from './sliders.ts'
import { stripMeta } from './meta.ts'

/** Edits that only change the metadata block, so they work while the code is not run. */
/** The nodes that an Add puts in the metadata block, and not in the code. */
const META_NODES = new Set(['Keyboard', 'Pad', 'MidiIn', 'MidiOut', 'MidiMonitor', 'Tip', 'Slider'])

export function isMetaEdit(edit: Edit): boolean {
  switch (edit.type) {
    case 'move':
    case 'place':
    case 'group':
    case 'ungroup':
      return true
    case 'add':
      return META_NODES.has(edit.nodeType)
    case 'connect':
      return sends(edit.from) || (!!edit.notes && sends(edit.to))
    case 'disconnect':
      return sends(edit.edge)
    case 'delete':
      // the tags of an info are in the code, which must run again
      return sends(edit.node) && !edit.node.startsWith('info:')
    case 'setParam':
      // the value of a slider is in the code, its range in the block
      if (edit.node.startsWith(SLIDER_PREFIX)) return edit.param !== 'value'
      return sends(edit.node)
    case 'setProp':
      return sends(edit.node)
    default:
      return false
  }
}

/** The id of a node, or of a cable from it, is of a keyboard, a pad, a MIDI input or a tip: they are only in the metadata block. */
const sends = (id: string) =>
  id.startsWith('keyboard:') ||
  id.startsWith('pad:') ||
  id.startsWith('midi:') ||
  id.startsWith('midiout:') ||
  id.startsWith('monitor:') ||
  id.startsWith('tip:') ||
  id.startsWith('info:') ||
  id.startsWith(SLIDER_PREFIX)

/** A name for what is new, which no variable has. */
const fresh = (program: Program, base: string) => {
  let name = base
  for (let i = 2; program.names.has(name); i++) name = `${base}${i}`
  return name
}

/** The word for an instrument in a pattern: `playKick` is `kick`. */
const wordFor = (name: string) => {
  const word = name.replace(/^play(?=[A-Z])/, '')
  return word[0]!.toLowerCase() + word.slice(1)
}

/** Words of a mini-notation pattern, with what operators stick to them taken off. */
const wordsOf = (pattern: string) => pattern.match(/[^\s[\]<>{}(),*/!@~?:|]+/g) ?? []

/** Where the code of index.js starts. */
const startOf = (document: string) =>
  splitFiles(stripMeta(document)).find((s) => s.file === 'index.js')?.offset ?? 0

/** How the code names things of the runtime, with an import line for those it does not have. */
export type RuntimeName = 'play' | 'Clock' | 'wamParam' | 'createTransport'
/** Which of the two names of what a script gets of wada-wada has each: `wamParam` is of the plugins. */
const SOURCE: Record<RuntimeName, 'runtime' | 'plugins'> = {
  play: 'runtime',
  Clock: 'runtime',
  wamParam: 'plugins',
  createTransport: 'runtime',
}
export function runtimeNames(
  document: string,
  program: Program,
  wanted: RuntimeName[],
  changes: Change[],
): Partial<Record<RuntimeName, string>> {
  const found: Partial<Record<RuntimeName, string>> = {}
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') continue
    for (const specifier of statement.specifiers as AnyNode[])
      for (const name of wanted) {
        if (libraryOf(statement.source.value) !== SOURCE[name]) continue
        if (specifier.type === 'ImportNamespaceSpecifier')
          found[name] ??= `${specifier.local.name}.${name}`
        else if (specifier.imported?.name === name) found[name] = specifier.local.name
      }
  }
  const missing = wanted.filter((name) => !found[name])
  for (const name of missing) {
    if (program.names.has(name)) refuse(`\`${name}\` is already used for something else`)
    found[name] = name
  }
  const at = startOf(document)
  for (const source of new Set(missing.map((name) => SOURCE[name]))) {
    const names = missing.filter((name) => SOURCE[name] === source)
    changes.push({
      from: at,
      to: at,
      insert: `import { ${names.join(', ')} } from "@wada-wada/${source}";\n`,
    })
  }
  return found
}

/** The code of an instrument that plays a note as a short tone: the one that Add makes. */
const instrumentSource = (name: string, ctx: string, out = `${ctx}.destination`) =>
  `/**
 * @instrument
 * @param {number} time       @time
 * @param {number} frequency  @hz
 * @param {number} duration   @duration
 */
const ${name} = (time, frequency, duration) => {
  const osc = new OscillatorNode(${ctx}, { frequency });
  const env = new GainNode(${ctx}, { gain: 0 });
  env.gain.setValueAtTime(0.2, time);
  env.gain.linearRampToValueAtTime(0, time + duration);
  osc.connect(env).connect(${out});
  osc.start(time);
  osc.stop(time + duration);
};`

function addInstrument(document: string, program: Program): Change[] {
  const context = audioContext(program)
  if (!context) refuse('there is no `const … = new AudioContext()` at the top level')
  const name = fresh(program, 'playVoice')
  return [append(document, program, instrumentSource(name, context!.name))]
}

/** `clock` of `{ clock }`, or `ctx: audio` of a different name. */
const option = (key: string, name: string) => (key === name ? key : `${key}: ${name}`)

/** A transport of the code: a tempo and a signature, which nothing follows until a cable or a line says so. */
function addTransport(document: string, program: Program): Change[] {
  const context = audioContext(program)
  if (!context) refuse('there is no `const … = new AudioContext()` at the top level')
  const changes: Change[] = []
  const create = runtimeNames(document, program, ['createTransport'], changes).createTransport!
  const call = `${create}(${context!.name}, { bpm: 120, signature: [4, 4] })`
  changes.push(
    append(document, program, `/** @transport */\nconst ${fresh(program, 'transport')} = ${call};`),
  )
  return changes
}

function addClip(document: string, program: Program): Change[] {
  const context = audioContext(program)
  if (!context) refuse('there is no `const … = new AudioContext()` at the top level')
  const changes: Change[] = []

  const play = runtimeNames(document, program, ['play'], changes).play!

  const clock = [...program.top.values()].find((variable) => {
    const init = (variable.defs[0]?.node as unknown as AnyNode | undefined)?.init as AnyNode
    return init?.type === 'NewExpression' && init.callee.name === 'Clock'
  })
  const options = clock
    ? `{ ${option('clock', clock.name)} }`
    : `{ ${option('ctx', context!.name)} }`

  // not connected to anything: that is for the graph to do, and an instrument may not be the one
  const call = `${play}("~", null, ${options})`
  changes.push(append(document, program, `const ${fresh(program, 'sequence')} = ${call};`))
  return changes
}

const RESERVED = new Set(
  (
    'await break case catch class const continue debugger default delete do else enum export extends ' +
    'false finally for function if implements import in instanceof interface let new null package ' +
    'private protected public return static super switch this throw true try typeof var void while ' +
    'with yield async of arguments eval undefined NaN Infinity'
  ).split(' '),
)

/** A name for a variable from any text: letters and digits, never a keyword. */
function identifierOf(name: string) {
  let id = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (!id) id = 'clip'
  if (/^\d/.test(id)) id = `_${id}`
  return RESERVED.has(id) ? `${id}_` : id
}

/**
 * A clip as code. A pattern with voices that play at once is an array, a voice on every line;
 * one voice is a string, though it was given as an array of one.
 */
function clipSource(
  variable: string,
  play: string,
  clip: { name: string; pattern: string | string[] },
  voice: string,
  clock: string,
) {
  const { pattern } = clip
  const voices = typeof pattern === 'string' ? [pattern] : pattern
  if (!voices.length) refuse(`the clip ${clip.name} has no voices`)
  const options = `{ clock: ${clock}, name: ${JSON.stringify(clip.name)} }`
  if (voices.length === 1)
    return `const ${variable} = ${play}(${JSON.stringify(voices[0])}, ${voice}, ${options});`
  return [
    `const ${variable} = ${play}(`,
    '  [',
    ...voices.map((text) => `    ${JSON.stringify(text)},`),
    '  ],',
    `  ${voice},`,
    `  ${options},`,
    ');',
  ].join('\n')
}

function importClips(
  document: string,
  program: Program,
  edit: Extract<Edit, { type: 'importClips' }>,
): Change[] {
  const context = audioContext(program)
  if (!context) refuse('there is no `const … = new AudioContext()` at the top level')
  if (!edit.clips.length) refuse('there are no clips to import')
  if (!Number.isFinite(edit.cps) || edit.cps <= 0)
    refuse(`the tempo of ${edit.cps} cycles per second can not be used`)
  const changes: Change[] = []
  const runtime = runtimeNames(document, program, ['Clock', 'play'], changes)
  const used = new Set(program.names)
  const take = (base: string) => {
    let name = base
    for (let i = 2; used.has(name); i++) name = `${base}${i}`
    used.add(name)
    return name
  }
  const clock = take('midiClock')
  const voice = take('playVoice')
  // many notes sound at once, so the instrument has a level of its own to turn down
  const level = take('voiceGain')
  const blocks = [
    `const ${clock} = new ${runtime.Clock}(${context!.name}, { cps: ${Number(edit.cps.toPrecision(6))} });`,
    `const ${level} = new GainNode(${context!.name}, { gain: 0.5 });\n${level}.connect(${context!.name}.destination);`,
    instrumentSource(voice, context!.name, level),
    ...edit.clips.map((clip) =>
      clipSource(take(identifierOf(clip.name)), runtime.play!, clip, voice, clock),
    ),
  ]
  changes.push(append(document, program, blocks.join('\n\n')))
  return changes
}

function addKeyboard(document: string): Change[] {
  return arrange(document, ({ keyboards }) => {
    let name = 'keys'
    for (let i = 2; name in keyboards; i++) name = `keys${i}`
    keyboards[name] = {}
  })
}

function addPad(document: string): Change[] {
  return arrange(document, ({ pads }) => {
    let name = 'pad'
    for (let i = 2; name in pads; i++) name = `pad${i}`
    pads[name] = {}
  })
}

function addMidi(document: string): Change[] {
  return arrange(document, ({ midi }) => {
    let name = 'midi'
    for (let i = 2; name in midi; i++) name = `midi${i}`
    midi[name] = {}
  })
}

function addMidiOut(document: string): Change[] {
  return arrange(document, ({ midiOut }) => {
    let name = 'out'
    for (let i = 2; name in midiOut; i++) name = `out${i}`
    midiOut[name] = {}
  })
}

function addMonitor(document: string): Change[] {
  return arrange(document, ({ monitors }) => {
    let name = 'monitor'
    for (let i = 2; name in monitors; i++) name = `monitor${i}`
    monitors[name] = {}
  })
}

function addTip(document: string): Change[] {
  return arrange(document, ({ tips }) => {
    let name = 'tip'
    for (let i = 2; name in tips; i++) name = `tip${i}`
    // written out, so that there is a text to find and change
    tips[name] = { text: TIP_TEXT }
  })
}

function addSlider(document: string, program: Program): Change[] {
  return arrange(document, ({ sliders }) => {
    // a Variable slider is named by its variable, so no variable's name is free
    let name = 'slider'
    for (let i = 2; name in sliders || program.names.has(name); i++) name = `slider${i}`
    sliders[name] = {}
  })
}

const variableOf = (document: string, id: string) =>
  variableSlidersOf(document).find((s) => sliderId(s.name) === id)

/** The value of a Variable slider, or an end of the range of a Parameter slider. */
function setSlider(document: string, id: string, param: string, value: number): Change[] {
  const variable = variableOf(document, id)
  if (variable && param === 'value') {
    if (!Number.isFinite(value)) refuse('not a number')
    return [{ from: variable.start, to: variable.end, insert: String(value) }]
  }
  if (variable) refuse('the range of a Variable slider is in its comment')
  if (param !== 'min' && param !== 'max') refuse(`a slider without a target has no ${param}`)
  if (!Number.isFinite(value)) refuse('not a number')
  return arrange(document, ({ sliders }) => {
    const was = sliders[nameOf(id)] ?? refuse(`there is no node ${id}`)
    const next = { ...was, [param]: value }
    const { min, max } = sliderRange(was)
    const ends = { min, max, [param as 'min' | 'max']: value }
    if (!(ends.min < ends.max)) refuse('the minimum must be below the maximum')
    sliders[nameOf(id)] = { ...next, ...ends }
  })
}

/** A slider controls one parameter: the one that it is connected to last. */
function connectSlider(
  document: string,
  source: GraphNode,
  target: GraphNode,
  { param, range }: Extract<Edit, { type: 'connect' }>,
): Change[] {
  if (source.type !== 'Slider' || (source.event as { variable?: string })?.variable)
    refuse('a Variable slider takes no connection')
  if (isEventNode(target) || !param) refuse('a connection goes from a slider to a parameter')
  return arrange(document, ({ sliders }) => {
    const [min, max] = range ?? [undefined, undefined]
    const { step } = sliders[nameOf(source.id)] ?? {}
    sliders[nameOf(source.id)] = JSON.parse(
      JSON.stringify({ to: target.id, param, min, max, step }),
    )
  })
}

/** The note of a pad, or the lowest key and the semitones of a keyboard: whole numbers. */
function setPitch(document: string, id: string, param: string, value: number): Change[] {
  if (id.startsWith(MIDI_OUT_PREFIX)) {
    if (param !== 'channel') refuse(`a MIDI output has no ${param}`)
    if (!Number.isFinite(value)) refuse('not a number')
    const channel = Math.max(1, Math.min(MIDI_CHANNELS, Math.round(value)))
    return arrange(document, ({ midiOut }) => {
      const { channel: _, ...rest } = midiOut[nameOf(id)] ?? refuse(`there is no node ${id}`)
      midiOut[nameOf(id)] = channel === MIDI_OUT_CHANNEL ? rest : { ...rest, channel }
    })
  }
  if (id.startsWith('midi:')) {
    if (param !== 'channel') refuse(`a MIDI input has no ${param}`)
    if (!Number.isFinite(value)) refuse('not a number')
    // 0 is every channel, and is not written
    const channel = Math.max(0, Math.min(MIDI_CHANNELS, Math.round(value)))
    return arrange(document, ({ midi }) => {
      const { channel: _, ...rest } = midi[nameOf(id)] ?? refuse(`there is no node ${id}`)
      midi[nameOf(id)] = channel ? { ...rest, channel } : rest
    })
  }
  const keyboard = id.startsWith('keyboard:')
  if (param !== 'pitch' && !(keyboard && param === 'range'))
    refuse(`a ${keyboard ? 'keyboard' : 'pad'} has no ${param}`)
  if (!Number.isFinite(value)) refuse('not a number')
  const whole = Math.round(value)
  if (keyboard)
    return arrange(document, ({ keyboards }) => {
      const was = keyboards[nameOf(id)] ?? refuse(`there is no node ${id}`)
      const range =
        param === 'range'
          ? Math.max(1, Math.min(KEYBOARD_SPAN, whole))
          : (was.range ?? KEYBOARD_RANGE)
      // the top key is a MIDI note too
      const top = 127 - range
      const pitch = Math.max(
        0,
        Math.min(top, param === 'pitch' ? whole : (was.pitch ?? KEYBOARD_PITCH)),
      )
      keyboards[nameOf(id)] = { ...was, pitch, range }
    })
  const pitch = Math.max(0, Math.min(127, whole))
  return arrange(document, ({ pads }) => {
    const pad = pads[nameOf(id)] ?? refuse(`there is no node ${id}`)
    pads[nameOf(id)] = { ...pad, pitch }
  })
}

/**
 * Whether a sequence starts by itself, as the `autostart` of the options of its `play`.
 * It is on without it, so only off is written, and on is written only where it was off.
 */
function setAutostart(program: Program, id: string, prop: string, value: unknown): Change[] {
  if (prop !== 'autostart') refuse(`${id} has no ${prop}`)
  if (typeof value !== 'boolean') refuse('autostart is on or off')
  const clip = clipSites(program).find((c) => c.id === id) ?? refuse(`there is no node ${id}`)
  const args = clip!.call.arguments as AnyNode[]
  const options = args[2]
  if (!options) {
    if (value) return []
    // the pattern and the voices come first
    const last = args.at(-1)!
    const rest = args.length < 2 ? ', null' : ''
    return [{ from: last.end, to: last.end, insert: `${rest}, { autostart: false }` }]
  }
  if (options.type !== 'ObjectExpression') refuse("the options can't be followed")
  const found = (options.properties as AnyNode[]).find(
    (p) => p.type === 'Property' && !p.computed && (p.key.name ?? p.key.value) === 'autostart',
  )
  if (found) return [{ from: found.value.start, to: found.value.end, insert: String(value) }]
  if (value) return []
  const first = options.properties[0]
  return first
    ? [{ from: first.start, to: first.start, insert: 'autostart: false, ' }]
    : [{ from: options.start, to: options.end, insert: '{ autostart: false }' }]
}

/** The device that a MIDI input listens to: its name, or nothing for all of them. */
function setDevice(document: string, id: string, prop: string, value: unknown): Change[] {
  if (id.startsWith(KEYBOARD_PREFIX) || id.startsWith(PAD_PREFIX)) {
    if (prop !== 'thru') refuse(`${id} has no ${prop}`)
    if (typeof value !== 'boolean') refuse('thru is on or off')
    // on is the way it is without it
    const set = <T extends { thru?: boolean }>(was: T): T => {
      const { thru: _, ...rest } = was
      return (value ? rest : { ...rest, thru: false }) as T
    }
    return arrange(document, ({ keyboards, pads }) => {
      const list = id.startsWith(KEYBOARD_PREFIX) ? keyboards : pads
      list[nameOf(id)] = set(list[nameOf(id)] ?? refuse(`there is no node ${id}`))
    })
  }
  if (id.startsWith('tip:')) {
    if (prop !== 'text') refuse(`a tip has no ${prop}`)
    if (typeof value !== 'string') refuse('the text of a tip is a text')
    if (isInlineName(nameOf(id))) {
      const tip = inlineTipsOf(document).find((t) => t.name === nameOf(id))
      if (!tip) refuse(`there is no node ${id}`)
      // a one-line comment, as the text in it is: the lines of a longer one are put in one
      return [{ from: tip!.textStart, to: tip!.textEnd, insert: value.replace(/\*\//g, '* /') }]
    }
    return arrange(document, ({ tips }) => {
      tips[nameOf(id)] = { ...(tips[nameOf(id)] ?? refuse(`there is no node ${id}`)), text: value }
    })
  }
  if (id.startsWith('monitor:')) {
    if (prop !== 'mode') refuse(`a monitor has no ${prop}`)
    if (value !== 'roll' && value !== 'info') refuse('a monitor shows a roll or info')
    return arrange(document, ({ monitors }) => {
      const { mode: _, ...rest } = monitors[nameOf(id)] ?? refuse(`there is no node ${id}`)
      monitors[nameOf(id)] = value === 'info' ? { ...rest, mode: 'info' } : rest
    })
  }
  const out = id.startsWith(MIDI_OUT_PREFIX)
  if (!(out || id.startsWith('midi:')) || prop !== 'device') refuse(`${id} has no ${prop}`)
  if (typeof value !== 'string') refuse('a device is a name')
  if (out)
    return arrange(document, ({ midiOut }) => {
      const { device: _, ...rest } = midiOut[nameOf(id)] ?? refuse(`there is no node ${id}`)
      midiOut[nameOf(id)] = value ? { ...rest, device: value as string } : rest
    })
  return arrange(document, ({ midi }) => {
    const { device: _, ...rest } = midi[nameOf(id)] ?? refuse(`there is no node ${id}`)
    midi[nameOf(id)] = value ? { ...rest, device: value as string } : rest
  })
}

/** Where a new entry goes in an object of voices. */
function addVoice(document: string, clip: ClipSite, word: string, name: string): Change {
  const object = clip.voices!
  const entry = word === name ? name : `${word}: ${name}`
  const properties = object.properties as AnyNode[]
  const last = properties.at(-1)
  if (!last) return { from: object.start, to: object.end, insert: `{ ${entry} }` }
  // as the others are laid out: one to a line, or all on one
  const lineStart = document.lastIndexOf('\n', last.start - 1) + 1
  const indent = document.slice(lineStart, last.start)
  if (/^\s+$/.test(indent) && document.slice(object.start, last.start).includes('\n'))
    return { from: last.end, to: last.end, insert: `,\n${indent}${entry}` }
  return { from: last.end, to: last.end, insert: `, ${entry}` }
}

/**
 * Moves an instrument that is declared below a sequence to just above it, so the sequence
 * can use it. That is refused when the instrument uses something declared further down.
 */
function raise(
  document: string,
  program: Program,
  instrument: Instrument,
  clip: ClipSite,
  name: string,
): Change[] {
  const variable = program.top.get(instrument.name)
  if (variable?.defs[0]?.node.type === 'FunctionDeclaration') return [] // hoisted
  if (instrument.end <= clip.call.start) return []
  const above = clip.statement.start
  for (const other of program.top.values()) {
    const def = other.defs[0]?.node as unknown as AnyNode | undefined
    if (other === variable || !def || def.type === 'FunctionDeclaration' || def.start < above)
      continue
    const used = other.references.some((r) => {
      const at = (r.identifier as unknown as AnyNode).start
      return at >= instrument.start && at < instrument.end
    })
    if (used)
      refuse(`${instrument.name} is declared below ${name} and uses ${other.name}, which is`)
  }
  const lineStart = document.lastIndexOf('\n', above - 1) + 1
  return [
    {
      from: lineStart,
      to: lineStart,
      insert: `${document.slice(instrument.start, instrument.end)}\n\n`,
    },
    remove(document, instrument),
  ]
}

/** A keyboard, pad or MIDI input plays one more instrument. */
function connectSender(document: string, type: string, from: string, name: string): Change[] {
  return arrange(document, ({ keyboards, pads, midi, clips }) => {
    const key = nameOf(from)
    if (type === 'Clip') {
      const was = clips[key] ?? {}
      clips[key] = { ...was, instruments: [...(was.instruments ?? []), name] }
    } else if (type === 'Keyboard') {
      const keyboard = keyboards[key] ?? {}
      keyboards[key] = replaying(keyboard, [...playedBy(keyboard), name])
    } else {
      const list = type === 'Pad' ? pads : midi
      const was = list[key] ?? {}
      list[key] = { ...was, instruments: [...(was.instruments ?? []), name] }
    }
  })
}

/** Whether notes sent to a node arrive at another, over the cables that there are. */
function reaches(graph: Graph, from: string, to: string): boolean {
  const seen = new Set<string>()
  const todo = [from]
  for (let id = todo.pop(); id !== undefined; id = todo.pop()) {
    if (id === to) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const e of graph.edges) if (e.kind === 'event' && e.from === id) todo.push(e.to)
  }
  return false
}

/** Refuses a cable that is not notes from a sender to what plays them. Whether it comes from a sender. */
function checkConnect(graph: Graph, source: GraphNode, target: GraphNode): boolean {
  if (!isEventNode(source) || !isEventNode(target))
    refuse(
      "notes and audio can't be mixed: connect sequences, keyboards, pads and MIDI inputs to instruments",
    )
  // a sequence plays its instruments in its code, and sends to the rest from the block
  const sender =
    ['Keyboard', 'Pad', 'MidiIn'].includes(source.type) ||
    (source.type === 'Clip' && target.type !== 'Instrument')
  if (
    source.type === 'Instrument' ||
    source.type === 'MidiOut' ||
    source.type === 'MidiMonitor' ||
    !['Instrument', 'MidiOut', 'MidiMonitor', 'Keyboard', 'Pad'].includes(target.type)
  )
    refuse('notes go from a sequence, a keyboard, a pad or a MIDI input to an instrument')
  if (reaches(graph, target.id, source.id))
    refuse('that would be a loop: the notes would come back to where they started')
  if (graph.edges.some((e) => e.from === source.id && e.to === target.id))
    refuse('already connected')
  return sender
}

/** A tip is about one node more. */
function connectTip(document: string, source: GraphNode, target: GraphNode): Change[] {
  if (source.type !== 'Tip' || target.id === source.id)
    refuse('a connection goes from a tip to what it is about')
  const name = nameOf(source.id)
  if (isInlineName(name)) refuse('a tip in the code is about the node below it: move the comment')
  if (readMeta(document).meta?.tips?.[name]?.to?.includes(target.id)) refuse('already connected')
  return arrange(document, ({ tips }) => {
    tips[name] = { ...tips[name], to: [...(tips[name]?.to ?? []), target.id] }
  })
}

/** An info is about one node more. */
function connectInfo(document: string, source: GraphNode, target: GraphNode): Change[] {
  if (source.type !== 'Info' || target.id === source.id)
    refuse('a connection goes from an info to what it is about')
  const name = nameOf(source.id)
  if (readMeta(document).meta?.infos?.[name]?.to?.includes(target.id)) refuse('already connected')
  return arrange(document, ({ infos }) => {
    infos[name] = { ...infos[name], to: [...(infos[name]?.to ?? []), target.id] }
  })
}

/** A sequence plays one more instrument: a voice is written, or the voices are changed. */
function connectClip(
  document: string,
  program: Program,
  instruments: Instrument[],
  instrument: Instrument,
  from: string,
): Change[] {
  const clip = clipSites(program).find((c) => c.id === from) ?? refuse(`there is no node ${from}`)
  if (!clip!.voices) refuse(`${nameOf(from)} has no voices`)
  // an instrument below the sequence is moved above it, if what it uses is there already
  const reorder = raise(document, program, instrument, clip!, nameOf(from))
  // `play("c3 e3", null)` has nothing: a pitched instrument plays all notes, others get a word
  if (clip!.none && instrument.pitch)
    return [
      { from: clip!.voices!.start, to: clip!.voices!.end, insert: instrument.name },
      ...reorder,
    ]
  if (clip!.none)
    return [
      {
        from: clip!.voices!.start,
        to: clip!.voices!.end,
        insert: `{ ${wordFor(instrument.name)}: ${instrument.name} }`.replace(
          /^\{ (\w+): \1 \}$/,
          '{ $1 }',
        ),
      },
      ...reorder,
    ]
  // `play("c3 e3", playPiano)`: all notes go to one instrument, and it is another now
  if (clip!.voices!.type === 'Identifier') {
    // a map kept in a variable is not one instrument
    if (!instruments.some((i) => i.name === clip!.voices!.name))
      refuse(`the voices of ${nameOf(from)} are not a plain object`)
    return [
      { from: clip!.voices!.start, to: clip!.voices!.end, insert: instrument.name },
      ...reorder,
    ]
  }
  if (!clip!.entries) refuse(`the voices of ${nameOf(from)} are not a plain object`)
  const taken = new Set(clip!.entries!.map((e) => e.word))
  let word = wordFor(instrument.name)
  for (let i = 2; taken.has(word); i++) word = `${wordFor(instrument.name)}${i}`
  return [addVoice(document, clip!, word, instrument.name), ...reorder]
}

function connectEvent(
  document: string,
  program: () => Program,
  graph: Graph,
  instruments: Instrument[],
  edit: Extract<Edit, { type: 'connect' }>,
): Change[] {
  const { from, to } = edit
  const source = graph.nodes.find((n) => n.id === from)
  const target = graph.nodes.find((n) => n.id === to)
  if (!source || !target) refuse(`there is no node ${source ? to : from}`)
  // a tip is about any node, a slider included: it is looked at before the slider is
  if (source!.type === 'Info') return connectInfo(document, source!, target!)
  if (source!.type === 'Tip' || target!.type === 'Tip' || target!.type === 'Info')
    return connectTip(document, source!, target!)
  if (source!.type === 'Slider' || target!.type === 'Slider')
    return connectSlider(document, source!, target!, edit)
  if (source!.type === 'Transport' || target!.type === 'Transport')
    return connectClock(document, program(), source!, target!)
  // a plugin that takes MIDI, or sends it, has a port for notes
  if (source!.midi || target!.midi)
    return connectNotes(document, graph, instruments, source!, target!)
  const sender = checkConnect(graph, source!, target!)

  if (sender)
    return connectSender(
      document,
      source!.type,
      from,
      target!.type === 'Instrument' ? instrumentOf(instruments, to)!.name : to,
    )
  const instrument = instrumentOf(instruments, to)!

  return connectClip(document, program(), instruments, instrument, from)
}

/**
 * A transport to what follows it: `{ transport: name }` in the options of the call that makes the follower, which is a sequence
 * (`play`) or a Jig (`loadJig`) of the top level. One that follows another transport follows this one instead.
 */
function connectClock(
  document: string,
  program: Program,
  source: GraphNode,
  target: GraphNode,
): Change[] {
  if (source.type !== 'Transport') refuse('a transport is connected from, to what follows it')
  const site =
    followSites(program).find((s) => s.node === target.id) ??
    refuse(
      `${target.id} does not follow a transport: it is not made by \`play\` or \`loadJig\` at the top level`,
    )
  const name = nameOf(source.id)
  const declared = transportsOf(document).find((t) => t.name === name)
  if (declared && declared.end > site!.call.start)
    refuse(`${name} is declared below ${target.id}: move it above first`)
  const option = name === 'transport' ? 'transport' : `transport: ${name}`
  const { call, options, property } = site!
  if (property) {
    if (site!.transport === source.id) refuse('already connected')
    return [{ from: property.start, to: property.end, insert: option }]
  }
  const args = call.arguments as AnyNode[]
  if (options?.type === 'ObjectExpression') {
    const last = (options.properties as AnyNode[]).at(-1)
    return [
      last
        ? { from: last.end, to: last.end, insert: `, ${option}` }
        : { from: options.start, to: options.end, insert: `{ ${option} }` },
    ]
  }
  if (options)
    refuse(`the options of ${target.id} are not written out: \`transport\` cannot be added to them`)
  if (args.length < 2)
    refuse(
      `the call that makes ${target.id} has no ${args.length ? 'voices' : 'arguments'} to put options after`,
    )
  const end = args.at(-1)!.end
  return [{ from: end, to: end, insert: `, { ${option} }` }]
}

/** Takes the option `transport` out of the call of what followed it. */
function disconnectClock(program: Program, edge: GraphEdge): Change[] {
  const site =
    followSites(program).find((s) => s.node === edge.to && s.transport === edge.from) ??
    refuse('the cable is not written as the option `transport` of a call')
  const { options, property } = site!
  const list = options!.properties as AnyNode[]
  const at = list.indexOf(property!)
  if (list.length === 1) {
    // all that the options say: the argument goes, with the comma before it
    const args = site!.call.arguments as AnyNode[]
    const before = args[args.indexOf(options!) - 1]!
    return [{ from: before.end, to: options!.end, insert: '' }]
  }
  return at > 0
    ? [{ from: list[at - 1]!.end, to: property!.end, insert: '' }]
    : [{ from: property!.start, to: list[1]!.start, insert: '' }]
}

/** What a sender keeps in its list for a node: a plugin by `jig:` and its id, the others as ever. */
const entryFor = (graph: Graph, id: string) => {
  const node = graph.nodes.find((n) => n.id === id)
  return node && !isEventNode(node) && node.midi ? `${JIG_PREFIX}${id}` : entryOf(id)
}

/**
 * Notes to a plugin, from what sends them (a keyboard, a pad, a MIDI input, a sequence), or from a plugin to what shows or
 * plays them. The plugin is `jig:` and its id in the list of the sender, and a plugin that sends has a list of its own, by id.
 */
function connectNotes(
  document: string,
  graph: Graph,
  instruments: Instrument[],
  source: GraphNode,
  target: GraphNode,
): Change[] {
  if (source.id === target.id) refuse('a plugin does not play itself')
  if (graph.edges.some((e) => e.from === source.id && e.to === target.id))
    refuse('already connected')
  if (source.midi && !isEventNode(source)) {
    if (!source.midi.out) refuse(`${source.id} sends no notes`)
    if (!['Instrument', 'MidiOut', 'MidiMonitor', 'Keyboard', 'Pad'].includes(target.type))
      refuse('notes of a plugin go to an instrument, a keyboard, a pad, a monitor or a MIDI output')
    if (reaches(graph, target.id, source.id))
      refuse('that would be a loop: the notes would come back to where they started')
    const entry =
      target.type === 'Instrument' ? instrumentOf(instruments, target.id)!.name : target.id
    return arrange(document, ({ jigs }) => {
      const was = jigs[source.id] ?? {}
      jigs[source.id] = { ...was, instruments: [...(was.instruments ?? []), entry] }
    })
  }
  if (!target.midi?.in) refuse(`${target.id} takes no notes`)
  if (!['Keyboard', 'Pad', 'MidiIn', 'Clip'].includes(source.type))
    refuse('notes go to a plugin from a sequence, a keyboard, a pad or a MIDI input')
  if (reaches(graph, target.id, source.id))
    refuse('that would be a loop: the notes would come back to where they started')
  return connectSender(document, source.type, source.id, `${JIG_PREFIX}${target.id}`)
}

/** A pad or a MIDI input plays one instrument less. */
function dropCable(list: Record<string, { instruments?: string[] }>, name: string, to: string) {
  const was = list[name]
  if (!was) return
  const { instruments: _, ...rest } = was
  const left = (was.instruments ?? []).filter((i) => i !== to)
  list[name] = left.length ? { ...rest, instruments: left } : rest
}

/** The cables of a sequence to what is not in the code are in the block. */
function disconnectClip(document: string, from: string, to: string): Change[] {
  return arrange(document, ({ clips }) => {
    const was = clips[nameOf(from)]
    if (!was) return
    const left = (was.instruments ?? []).filter((i) => i !== to)
    if (left.length) clips[nameOf(from)] = { ...was, instruments: left }
    else delete clips[nameOf(from)]
  })
}

function disconnectEvent(
  document: string,
  program: () => Program,
  graph: Graph,
  id: string,
): Change[] {
  const edge = graph.edges.find((e) => e.id === id) ?? refuse(`there is no cable ${id}`)
  if (edge!.kind === 'tip' && edge!.from.startsWith('info:'))
    return arrange(document, ({ infos }) => {
      const { to = [], ...rest } = infos[nameOf(edge!.from)] ?? {}
      const left = to.filter((id) => id !== edge!.to)
      infos[nameOf(edge!.from)] = left.length ? { ...rest, to: left } : rest
    })
  if (edge!.kind === 'tip' && isInlineName(nameOf(edge!.from)))
    return refuse('a tip in the code is about the node below it: move the comment')
  if (edge!.kind === 'tip')
    return arrange(document, ({ tips }) => {
      const { to = [], ...rest } = tips[nameOf(edge!.from)] ?? {}
      const left = to.filter((id) => id !== edge!.to)
      tips[nameOf(edge!.from)] = left.length ? { ...rest, to: left } : rest
    })

  if (edge!.outPort === 'out:clock') return disconnectClock(program(), edge!)
  if (edge!.kind === 'control')
    return arrange(document, ({ sliders }) => {
      const { to: _, param: __, ...rest } = sliders[nameOf(edge!.from)] ?? {}
      sliders[nameOf(edge!.from)] = rest
    })

  // what the sender has in its list for the node that the cable goes to
  const entry = entryFor(graph, edge!.to)
  const starts = graph.nodes.find((n) => n.id === edge!.from)
  // a plugin that sends notes keeps them in the block by its id
  if (starts && !isEventNode(starts) && starts.midi)
    return arrange(document, ({ jigs }) => {
      const { instruments: played = [], ...rest } = jigs[edge!.from] ?? {}
      const left = played.filter((i) => i !== entry)
      if (left.length) jigs[edge!.from] = { ...rest, instruments: left }
      else if (Object.keys(rest).length) jigs[edge!.from] = rest
      else delete jigs[edge!.from]
    })

  if (edge!.from.startsWith('keyboard:'))
    return arrange(document, ({ keyboards }) => {
      const keyboard = keyboards[nameOf(edge!.from)]
      if (keyboard)
        keyboards[nameOf(edge!.from)] = replaying(
          keyboard,
          playedBy(keyboard).filter((i) => i !== entry),
        )
    })

  if (edge!.from.startsWith('pad:') || edge!.from.startsWith('midi:'))
    return arrange(document, ({ pads, midi }) =>
      dropCable(edge!.from.startsWith('pad:') ? pads : midi, nameOf(edge!.from), entry),
    )

  if (edge!.from.startsWith('clip:') && isNodeEntry(entry))
    return disconnectClip(document, edge!.from, entry)

  return disconnectVoice(program(), edge!)
}

/** A sequence plays an instrument less: the voice is taken out of its code. */
function disconnectVoice(program: Program, edge: { from: string; to: string }): Change[] {
  const clip = clipSites(program).find((c) => c.id === edge.from) ?? refuse('no such sequence')
  const name = nameOf(edge.from)
  // all notes go to one instrument: it is none then
  if (clip!.voices?.type === 'Identifier')
    return [{ from: clip!.voices.start, to: clip!.voices.end, insert: 'null' }]
  if (!clip!.entries) refuse(`the voices of ${name} are not a plain object`)
  const instrument = nameOf(edge.to)
  const entries = clip!.entries!.filter((e) => e.name === instrument)
  if (!entries.length) refuse('the connection is not in the voices')
  if (clip!.pattern === undefined) refuse(`the pattern of ${name} is not a plain string`)
  const words = new Set(wordsOf(clip!.pattern!))
  for (const { word } of entries) if (words.has(word)) refuse(`the pattern still uses "${word}"`)

  const all = clip!.entries!
  const kept = all.filter((e) => !entries.includes(e))
  if (!kept.length)
    return [{ from: all[0]!.property.start, to: all.at(-1)!.property.end, insert: '' }]
  // the text up to the next entry goes with a removed one, the last takes the comma before it
  const changes: Change[] = []
  for (const [i, entry] of all.entries()) {
    if (!entries.includes(entry)) continue
    const next = all.slice(i + 1).find((e) => !entries.includes(e))
    if (next) {
      const to = all[i + 1]!.property.start
      changes.push({ from: entry.property.start, to, insert: '' })
    } else {
      // after the last that stays
      const before = all.slice(0, i).findLast((e) => !entries.includes(e))!
      changes.push({ from: before.property.end, to: entry.property.end, insert: '' })
    }
  }
  // removed entries in a row would overlap, so they are joined
  const merged: Change[] = []
  for (const change of changes.toSorted((a, b) => a.from - b.from)) {
    const prev = merged.at(-1)
    if (prev && change.from <= prev.to) prev.to = Math.max(prev.to, change.to)
    else merged.push(change)
  }
  return merged
}

/** Whether an edit is about instruments, sequences, keyboards or pads. */
function isEventEdit(graph: Graph, edit: Edit): boolean {
  const isEvent = (id: string) => {
    const node = graph.nodes.find((n) => n.id === id)
    return !!node && isEventNode(node)
  }
  switch (edit.type) {
    case 'add':
      return (eventTypes as readonly string[]).includes(edit.nodeType)
    case 'importClips':
      return true
    case 'connect':
      return isEvent(edit.from) || isEvent(edit.to)
    case 'disconnect': {
      const edge = graph.edges.find((e) => e.id === edit.edge)
      // notes from a plugin to another are a `connectMidi` of the code
      if (edge?.kind === 'event' && !isEvent(edge.from) && !isEvent(edge.to)) return false
      return edge?.kind === 'event' || edge?.kind === 'tip' || edge?.kind === 'control'
    }
    case 'delete':
      return isEvent(edit.node)
    case 'setParam':
      // the note of a pad is in the metadata block, not in the code
      return sends(edit.node)
    case 'setProp':
      return sends(edit.node) || edit.node.startsWith('clip:')
    default:
      return false
  }
}

/** What an `add` of a node of this kind writes. A kind of the code that is not one of these is a sequence. */
function addNode(document: string, program: () => Program, type: string): Change[] {
  const simple: Record<string, (document: string) => Change[]> = {
    Keyboard: addKeyboard,
    Pad: addPad,
    MidiIn: addMidi,
    MidiOut: addMidiOut,
    MidiMonitor: addMonitor,
    Tip: addTip,
  }
  const made = simple[type]
  if (made) return made(document)
  if (type === 'Info')
    return refuse('an info is made in the code: /** @info name */ before a console.info')
  if (type === 'Slider') return addSlider(document, program())
  if (type === 'Transport') return addTransport(document, program())
  return type === 'Instrument' ? addInstrument(document, program()) : addClip(document, program())
}

/**
 * The changes of an edit that is about instruments, sequences or keyboards, and
 * nothing for any other edit.
 */
export function eventChanges(document: string, graph: Graph, edit: Edit): Change[] | undefined {
  if (!isEventEdit(graph, edit)) return
  const instruments = instrumentsOf(document)
  const program = () => parseProgram(document)
  switch (edit.type) {
    case 'importClips':
      return importClips(document, program(), edit)
    case 'add':
      return addNode(document, program, edit.nodeType)
    case 'connect':
      return connectEvent(document, program, graph, instruments, edit)
    case 'disconnect':
      return disconnectEvent(document, program, graph, edit.edge)
    case 'delete':
      return deleteEvent(document, program, graph, instruments, edit.node)
    case 'setParam':
      return edit.node.startsWith(SLIDER_PREFIX)
        ? setSlider(document, edit.node, edit.param, edit.value)
        : setPitch(document, edit.node, edit.param, edit.value)
    case 'setProp':
      return edit.node.startsWith('clip:')
        ? setAutostart(program(), edit.node, edit.prop, edit.value)
        : setDevice(document, edit.node, edit.prop, edit.value)
  }
}
