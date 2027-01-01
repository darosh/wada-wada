// Edit commands from a view of the graph, turned into changes of the text. What
// can't be done safely is refused with the reason, never guessed.
import { applyChanges, type Change } from './changes.ts'
import { eventChanges, runtimeNames } from './event-edits.ts'
import {
  readMeta,
  forgetSliders,
  forgetInfos,
  forgetTips,
  tipsPointAt,
  type NodeCell,
  type Position,
} from './meta.ts'
import type { Graph, GraphNode, Primitive } from './model.ts'
import {
  constructorProps,
  declarationOf,
  isModule,
  paramEditing,
  propEditing,
  type Field,
} from './params.ts'
import { parseProgram, type AnyNode, type Program } from './program.ts'
import {
  append,
  arrange,
  audioContext,
  insertAfter,
  lineOf,
  refuse,
  remove,
  without,
} from './text.ts'
import type { EventType } from './model.ts'
import { pasteSnippet } from './snippet.ts'
import { setState } from './state-edit.ts'

export * from './params.ts'

export type Edit =
  /** Rewrites a number found with `paramEditing`. */
  | { type: 'set'; field: Field; value: number }
  /** Sets a parameter that no line sets yet. */
  | { type: 'setParam'; node: string; param: string; value: number }
  /** Writes the state of a module, as it is now, in the call that makes it: where it starts from. */
  | { type: 'setState'; node: string; state: unknown }
  /** Sets a property such as `type`, whether or not a line sets it. */
  | { type: 'setProp'; node: string; prop: string; value: Primitive }
  | { type: 'add'; nodeType: NodeType | EventType | CompositeType }
  /**
   * Writes clips whose patterns come from elsewhere, such as a MIDI file: one clock at `cps`
   * cycles per second, one instrument for all of them with a gain after it, and a clip each (they start with the next cycle).
   * A pattern is a string, or an array of strings for voices that play at once.
   */
  | { type: 'importClips'; cps: number; clips: { name: string; pattern: string | string[] }[] }
  /** `range` is what a slider gets when it is connected. */
  | {
      type: 'connect'
      from: string
      to: string
      param?: string
      range?: [number, number]
      /** Notes, from the note port of a plugin to that of another: `a.connectMidi(b)`. */
      notes?: boolean
    }
  | { type: 'disconnect'; edge: string }
  | { type: 'delete'; node: string }
  | { type: 'move'; positions: Record<string, Position> }
  /**
   * Writes cells of the 3D view, to `collapsed` while the nodes made of others are collapsed.
   * With none, forgets the ones there.
   */
  | { type: 'place'; cells: Record<string, NodeCell>; collapsed?: boolean }
  | { type: 'group'; name: string; members: string[] }
  | { type: 'ungroup'; name: string }
  /** Adds the code of a snippet, see `snippetOf`, with its variables renamed where needed. */
  | { type: 'paste'; text: string }

/**
 * Nodes that can be added: variable name, whether it has to be started, and the options
 * that the constructor needs. Left out are those that need something of the code
 * (`MediaElementAudioSourceNode`, `AudioWorkletNode`) and `ScriptProcessorNode`, which has
 * no constructor.
 */
const TYPES = {
  GainNode: ['gain', false],
  OscillatorNode: ['osc', true],
  ConstantSourceNode: ['constant', true],
  BiquadFilterNode: ['filter', false],
  DelayNode: ['delay', false],
  WaveShaperNode: ['shaper', false],
  StereoPannerNode: ['panner', false],
  DynamicsCompressorNode: ['compressor', false],
  AnalyserNode: ['analyser', false],
  ConvolverNode: ['convolver', false],
  PannerNode: ['spatial', false],
  // the identity filter: a filter with no coefficients cannot be made
  IIRFilterNode: ['iir', false, '{ feedforward: [1], feedback: [1] }'],
  ChannelSplitterNode: ['splitter', false],
  ChannelMergerNode: ['merger', false],
  // plays nothing until it has a buffer: the code has to give it one
  AudioBufferSourceNode: ['sample', true],
  MediaStreamAudioDestinationNode: ['streamOut', false],
} as const

/**
 * What is added for a node made of others: a class that extends a node, and one of it. Also the
 * nodes that need more than a constructor, which are added as a few lines of code: an input of the
 * microphone, an element, a worklet, and a Jig and a Web Audio Module, which are written as a comment.
 */
export const COMPOSITE_FX = 'CompositeFX'
export const COMPOSITE_SOURCE = 'CompositeSource'
export type TemplateType =
  | 'MediaStreamAudioSourceNode'
  | 'MediaElementAudioSourceNode'
  | 'AudioWorkletNode'
  | 'Jig'
  | 'Wam'
export type CompositeType = typeof COMPOSITE_FX | typeof COMPOSITE_SOURCE | TemplateType
export const compositeTypes: readonly CompositeType[] = [
  COMPOSITE_SOURCE,
  COMPOSITE_FX,
  'MediaStreamAudioSourceNode',
  'MediaElementAudioSourceNode',
  'AudioWorkletNode',
  'Jig',
  'Wam',
]

export type NodeType = keyof typeof TYPES
export const nodeTypes = Object.keys(TYPES) as NodeType[]

const number = (value: number) => {
  if (!Number.isFinite(value)) refuse('not a number')
  return String(Number(value.toPrecision(6)))
}

const nodeOf = (graph: Graph, id: string) =>
  graph.nodes.find((n) => n.id === id) ?? refuse(`there is no node ${id}`)

/** The call in `await call`, or the node itself. */
const awaited = (node: AnyNode): AnyNode => (node.type === 'AwaitExpression' ? node.argument : node)

/** How top-level code can name a node, and the context it belongs to. */
function reference(program: Program, node: GraphNode) {
  const source = node.source ?? refuse(`${node.id} has no source`)
  if (node.group) refuse(`${node.id} is part of a library object`)

  const global = (name: string) => {
    const variable = program.top.get(name)
    if (!variable) refuse(`${name} is not declared at the top level`)
    if (variable!.references.filter((r) => r.isWrite()).length > 1)
      refuse(`${name} is assigned more than once`)
    return variable!
  }

  if (node.type === 'AudioDestinationNode') {
    const context = source.variable ?? refuse('the AudioContext has no name')
    const declaration = global(context).defs[0]!.node as unknown as AnyNode
    const statement = program.parent(declaration)!
    return { text: `${context}.destination`, context, statement }
  }

  const found = declarationOf(program, source)
  if (!found)
    refuse(
      source.fn
        ? `${node.id} is created inside ${source.fn}()`
        : `${node.id} is not a top-level \`const\` of its own`,
    )
  const { statement, name } = found!
  global(name)
  const creation = program.at(source.start, source.end)!
  if (isModule(node)) {
    // the node is what the module gives, and its context is the second argument of `createInstance`
    const call = awaited(creation)
    // `loadJig(context, url)` of a Jig gives the node itself, a module gives it as `.audioNode`
    const jig = call.callee?.name === 'loadJig'
    const owner = call.arguments?.[jig ? 0 : 1] as AnyNode | undefined
    const context = owner?.type === 'Identifier' ? (owner.name as string) : undefined
    return { text: jig ? name : `${name}.audioNode`, context, statement, name }
  }
  const owner =
    creation.type === 'NewExpression' ? creation.arguments[0] : (creation.callee.object as AnyNode)
  const context = owner?.type === 'Identifier' ? (owner.name as string) : undefined
  return { text: name, context, statement, name }
}

/** `a`, `a.b` or `a.parameters.get("b")`: the variable it starts with. */
function root(node: AnyNode): AnyNode | undefined {
  if (node.type === 'Identifier') return node
  if (node.type === 'MemberExpression') return root(node.object)
  const isGet =
    node.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    node.callee.property.name === 'get' &&
    node.callee.object.property?.name === 'parameters'
  return isGet ? root(node.callee.object) : undefined
}

const method = (call: AnyNode): string | undefined =>
  call.type === 'CallExpression' && call.callee.type === 'MemberExpression'
    ? call.callee.property.name
    : undefined

/** `a.connect(b).connect(c)`: where it starts, and its calls in the order they run. */
function chainOf(outermost: AnyNode) {
  const calls: AnyNode[] = []
  let head = outermost
  while (method(head) === 'connect') {
    calls.unshift(head)
    head = head.callee.object
  }
  return { head, calls }
}

/** The chain can be taken apart when each part of it can be named again. */
const separable = ({ head, calls }: ReturnType<typeof chainOf>) =>
  !!root(head) && (calls.length === 1 || calls.every((c) => root(c.arguments[0])))

/** A `connect` that is part of a statement of the top level that only connects. */
function plainConnect(document: string, program: Program, start: number, end: number) {
  const call = program.at(start, end)
  const line = lineOf(document, start)
  if (!call || method(call) !== 'connect') refuse(`line ${line} is not a plain \`connect\``)
  let outermost = call!
  for (;;) {
    const next = program.parent(program.parent(outermost)!)
    if (!next || method(next) !== 'connect' || next.callee.object !== outermost) break
    outermost = next
  }
  const statement = program.parent(outermost)!
  if (statement.type !== 'ExpressionStatement')
    refuse(`line ${line} uses the result of \`connect\``)
  if (!program.body.includes(statement)) refuse(`line ${line} is not at the top level`)
  const chain = chainOf(outermost)
  if (!separable(chain)) refuse(`line ${line} chains connections that can't be taken apart`)
  return { statement, chain, index: chain.calls.indexOf(call!) }
}

/** Takes some calls out of a chain. What is left of it becomes statements of its own. */
function cut(document: string, statement: AnyNode, removed: Set<number>): Change {
  const { head, calls } = chainOf(statement.expression)
  const text = ({ start, end }: { start: number; end: number }) => document.slice(start, end)
  const parts: string[] = []
  let joined = false
  for (const [i, call] of calls.entries()) {
    if (removed.has(i)) {
      joined = false
      continue
    }
    const link = text({ start: call.callee.object.end, end: call.end })
    if (joined) parts[parts.length - 1] += link
    else parts.push(text(i ? calls[i - 1]!.arguments[0] : head) + link)
    joined = true
  }
  if (!parts.length) return remove(document, statement)
  const { start, end } = statement.expression
  const indent = text({ start: document.lastIndexOf('\n', start) + 1, end: start })
  return { from: start, to: end, insert: parts.join(`;\n${/^\s*$/.test(indent) ? indent : ''}`) }
}

/** Calls to take out, by statement. */
type Cuts = Map<AnyNode, Set<number>>
const mark = (cuts: Cuts, statement: AnyNode, index: number) =>
  cuts.set(statement, (cuts.get(statement) ?? new Set()).add(index))

function disconnect(document: string, program: Program, graph: Graph, id: string): Change[] {
  const edge = graph.edges.find((e) => e.id === id) ?? refuse(`there is no cable ${id}`)
  if (!edge.sources.length) refuse('the connection has no source')
  const cuts: Cuts = new Map()
  for (const { start, end } of edge.sources) {
    const { statement, chain, index } = plainConnect(document, program, start, end)
    // a later `disconnect` of the same pair would throw without the connection
    const from = root(index ? chain.calls[index - 1]!.arguments[0] : chain.head)!
    for (const { identifier } of program.variable(from)?.references ?? []) {
      const member = program.parent(identifier as unknown as AnyNode)
      const call = member && program.parent(member)
      if (call && method(call) === 'disconnect' && call.arguments.length)
        refuse(`line ${lineOf(document, call.start)} disconnects it again`)
    }
    mark(cuts, statement, index)
  }
  return [...cuts].map(([statement, removed]) => cut(document, statement, removed))
}

/**
 * What a use of the node in `at`, a statement of the top level, takes out with it: the calls of a
 * chain are marked in `cuts`. Says whether the whole statement goes. `used` refuses when the
 * statement is about more than the node.
 */
function claim(at: AnyNode, identifier: AnyNode, cuts: Cuts, used: () => never): boolean {
  if (at.type !== 'ExpressionStatement') used()
  const expression: AnyNode = at.expression
  const own = (target: AnyNode | undefined) => !!target && root(target) === identifier
  if (expression.type === 'AssignmentExpression') {
    if (!own(expression.left)) used()
    return true
  }
  if (!method(expression)) return used()

  const chain = chainOf(expression)
  if (chain.calls.length > 1) {
    if (!separable(chain)) used()
    // the calls into the node, and those out of it
    let found = false
    for (const [i, call] of chain.calls.entries()) {
      const from = i ? chain.calls[i - 1]!.arguments[0] : chain.head
      if (!own(from) && !own(call.arguments[0])) continue
      mark(cuts, at, i)
      found = true
    }
    if (!found) used()
    return false
  }
  const target: AnyNode = expression.callee.object
  const into = ['connect', 'disconnect'].includes(method(expression)!)
  const argument: AnyNode | undefined = expression.arguments[0]
  // `node.start()`, or `other.connect(node)`
  if (!own(target) && !(into && root(target) && own(argument))) used()
  return true
}

/** The statement of the top level that has `node` in it. */
function topLevelOf(program: Program, node: AnyNode): AnyNode {
  let at = node
  while (at.type !== 'Program' && !program.body.includes(at)) at = program.parent(at)!
  return at
}

/** Only when every use of the variable is a statement that is about the node alone. */
function removeNode(document: string, program: Program, graph: Graph, id: string): Change[] {
  const node = nodeOf(graph, id)
  if (node.type === 'AudioDestinationNode') refuse("the destination can't be deleted")
  const { statement, name } = reference(program, node)
  if (statement.declarations.length > 1) refuse('declared together with other variables')
  const variable = program.top.get(name!)!

  const statements = new Set<AnyNode>([statement])
  const cuts: Cuts = new Map()
  for (const reference of variable.references) {
    const identifier = reference.identifier as unknown as AnyNode
    const at = topLevelOf(program, identifier)
    if (at === statement) continue
    const line = lineOf(document, identifier.start)
    const used = () => refuse(`${name} is also used on line ${line}`)
    if (claim(at, identifier, cuts, used)) statements.add(at)
  }
  return [
    ...[...statements].map((s) => remove(document, s)),
    ...[...cuts].map(([s, removed]) => cut(document, s, removed)),
  ]
}

/** Where a node is made, for a `connect` to be written next to it. */
interface Place {
  text: string
  name: string
  context?: string
  statement: AnyNode
  /** The statements that the declaration is one of: the top level, or the body of a function. */
  body: AnyNode[]
}

/** A node made at the top level, or directly in the body of a function. */
function placeOf(program: Program, node: GraphNode): Place {
  const source = node.source ?? refuse(`${node.id} has no source`)
  if (node.group) refuse(`${node.id} is part of a library object`)
  const creation = program.at(source.start, source.end)
  const declarator = creation && program.parent(creation)
  const statement = declarator && program.parent(declarator)
  const block = statement && program.parent(statement)
  const inFunction =
    block?.type === 'BlockStatement' && /Function/.test(program.parent(block)?.type ?? '')
  if (!inFunction) return { ...reference(program, node), body: program.body } as Place
  if (declarator!.type !== 'VariableDeclarator' || declarator!.id.type !== 'Identifier')
    refuse(`${node.id} is not a \`const\` of its own`)
  const name: string = declarator!.id.name
  const variable = program.variable(declarator!.id)
  if (variable && variable.references.filter((r) => r.isWrite()).length > 1)
    refuse(`${name} is assigned more than once`)
  const owner =
    creation!.type === 'NewExpression' ? creation!.arguments[0] : creation!.callee?.object
  const context = owner?.type === 'Identifier' ? (owner.name as string) : undefined
  return { text: name, name, context, statement: statement!, body: block!.body }
}

function connect(
  document: string,
  program: Program,
  graph: Graph,
  { from, to, param, notes }: Extract<Edit, { type: 'connect' }>,
): Change[] {
  const source = nodeOf(graph, from)
  const target = nodeOf(graph, to)
  if (notes) return connectNotes(document, program, graph, source, target)
  if (source.outputs === 0) refuse(`${from} has no output`)
  if (!param && target.inputs === 0) refuse(`${to} has no input`)
  if (graph.edges.some((e) => e.from === from && e.to === to && e.param === param))
    refuse('already connected')
  const a = placeOf(program, source)
  const b = placeOf(program, target)
  if (a.context !== b.context) refuse('they may belong to different AudioContexts')

  const changes: Change[] = []
  let destination = b.text
  if (param && isModule(target)) {
    // a parameter of a module is no AudioParam: `wamParam` of the library makes one that is
    if (graph.edges.some((e) => e.to === to && e.param === param))
      refuse(`${param} is already moved by another node`)
    const names = runtimeNames(document, program, ['wamParam'], changes)
    destination = `${names.wamParam}(${b.text}, ${JSON.stringify(param)})`
  } else if (param)
    destination =
      target.type === 'AudioWorkletNode'
        ? `${b.text}.parameters.get(${JSON.stringify(param)})`
        : `${b.text}.${param}`

  const { after, indent } = connectionPlace(document, program, a, b)
  return [...changes, insertAfter(document, after, `${indent}${a.text}.connect(${destination});`)]
}

/** Notes from a plugin to another: `a.connectMidi(b)`, which is no chain and has no parameter. */
function connectNotes(
  document: string,
  program: Program,
  graph: Graph,
  source: GraphNode,
  target: GraphNode,
): Change[] {
  if (!source.midi?.out) refuse(`${source.id} sends no notes`)
  if (!target.midi?.in) refuse(`${target.id} takes no notes`)
  if (source.id === target.id) refuse('a plugin does not play itself')
  if (graph.edges.some((e) => e.kind === 'event' && e.from === source.id && e.to === target.id))
    refuse('already connected')
  const a = placeOf(program, source)
  const b = placeOf(program, target)
  if (a.context !== b.context) refuse('they may belong to different AudioContexts')
  const { after, indent } = connectionPlace(document, program, a, b)
  return [insertAfter(document, after, `${indent}${a.text}.connectMidi(${b.text});`)]
}

/** Takes out the statement `a.connectMidi(b)`, which is all that makes a cable of notes. */
function disconnectNotes(document: string, program: Program, graph: Graph, id: string): Change[] {
  const edge = graph.edges.find((e) => e.id === id) ?? refuse(`there is no cable ${id}`)
  if (!edge.sources.length) refuse('the connection has no source')
  return edge.sources.map(({ start, end }) => {
    const call = program.at(start, end)
    const statement = call && program.parent(call)
    if (!call || method(call) !== 'connectMidi' || statement?.type !== 'ExpressionStatement')
      refuse(`line ${lineOf(document, start)} is not a plain \`connectMidi\``)
    if (!program.body.includes(statement!))
      refuse(`line ${lineOf(document, start)} is not at the top level`)
    return remove(document, statement!)
  })
}

/**
 * Where the `connect` of two nodes goes: in the body of the function that one of them is
 * made in, or at the top level, after both are declared and after their other connections.
 */
function connectionPlace(document: string, program: Program, a: Place, b: Place) {
  const top = program.body
  if (a.body !== b.body && a.body !== top && b.body !== top)
    refuse('they are made in different functions')
  const body = a.body === b.body ? a.body : a.body === top ? b.body : a.body
  const declared = [a, b].filter((p) => p.body === body).map((p) => p.statement)
  let after = declared.toSorted((x, y) => y.end - x.end)[0]!
  for (const statement of body) {
    if (statement.start < after.end || statement.type !== 'ExpressionStatement') continue
    const call: AnyNode = statement.expression
    if (method(call) !== 'connect') continue
    const names = new Set([root(call.callee.object)?.name, root(call.arguments[0])?.name])
    if (names.has(a.name) || names.has(b.name)) after = statement
  }
  const line = document.lastIndexOf('\n', after.start - 1) + 1
  const before = document.slice(line, after.start)
  return { after, indent: /^\s*$/.test(before) ? before : '' }
}

/** Why a node can't be wired to anything, or nothing when it can. */
export function wiringReason(document: string, graph: Graph, id: string): string | undefined {
  try {
    const node = nodeOf(graph, id)
    // notes are written by the edits of events
    if (!node.event) placeOf(parseProgram(document), node)
  } catch (error) {
    return (error as Error).message
  }
}

/**
 * A class that extends `GainNode`, so that it is a node: what is connected to it reaches its
 * input, and only what comes out is sent on from the last of its own nodes. It has a parameter
 * with the range that it is meant for, and a `gain` that is that of its output.
 */
const compositeFXClass = (name: string) => `class ${name} extends GainNode {
  #output

  constructor(context, { cutoff = 1000, gain = 1 } = {}) {
    super(context);

    // reports the range and default of a param, which stays a real, connectable one
    const range = (param, min, max, value) => {
      for (const [key, v] of Object.entries({ minValue: min, maxValue: max, defaultValue: value }))
        Object.defineProperty(param, key, { value: v, enumerable: true });
      return param;
    };

    // its own nodes: this (the input) -> filter -> output
    const filter = new BiquadFilterNode(context, { frequency: cutoff });
    const output = new GainNode(context, { gain });
    super.connect(filter);
    filter.connect(output);
    this.#output = output;

    // what shows as its parameters: properties that are AudioParams
    this.cutoff = range(filter.frequency, 20, 20000, 1000);
    // the level of the whole node, in place of the gain of its input
    Object.defineProperty(this, 'gain', { value: output.gain, enumerable: true });
  }

  // connecting from it connects from its last node
  connect(...args) {
    this.#output.connect(...args);
    return args[0];
  }

  disconnect(...args) {
    this.#output.disconnect(...args);
  }
}`

/**
 * A class that extends `ConstantSourceNode`, so that it is a node with an output and no input:
 * a saw and a square an octave below it, driven by one `frequency`. Its `connect` is that of the
 * last node inside.
 */
const compositeSourceClass = (name: string) => `class ${name} extends ConstantSourceNode {
  #output

  constructor(context, { frequency = 110, gain = 0.2 } = {}) {
    super(context);

    // reports the range and default of a param, which stays a real, connectable one
    const range = (param, min, max, value) => {
      for (const [key, v] of Object.entries({ minValue: min, maxValue: max, defaultValue: value }))
        Object.defineProperty(param, key, { value: v, enumerable: true });
      return param;
    };

    // one param that drives two: a constant source feeds the same pitch to both oscillators
    // (their own frequency is 0, so the two add up)
    const pitch = new ConstantSourceNode(context, { offset: frequency });
    const output = new GainNode(context, { gain });
    pitch.start();

    // a saw on the pitch, and a square an octave below it
    const saw = new OscillatorNode(context, { type: 'sawtooth', frequency: 0 });
    const sub = new OscillatorNode(context, { type: 'square', frequency: 0 });
    const half = new GainNode(context, { gain: 0.5 });
    pitch.connect(saw.frequency);
    pitch.connect(half).connect(sub.frequency);
    saw.connect(output);
    sub.connect(output);
    saw.start();
    sub.start();
    this.#output = output;

    // what shows as its parameters: properties that are AudioParams
    this.frequency = range(pitch.offset, 20, 2000, 110);
    // the level of the whole node, in place of the offset of the constant
    Object.defineProperty(this, 'gain', { value: output.gain, enumerable: true });
    // the offset of the constant does nothing here: a property of its own that is not listed hides it
    Object.defineProperty(this, 'offset', { value: undefined });
  }

  // connecting from it connects from its last node
  connect(...args) {
    this.#output.connect(...args);
    return args[0];
  }

  disconnect(...args) {
    this.#output.disconnect(...args);
  }
}`

function addComposite(
  document: string,
  program: Program,
  context: string,
  kind: CompositeType,
): Change[] {
  const unique = (base: string) => {
    let name = base
    for (let i = 2; program.names.has(name); i++) name = `${base}${i}`
    return name
  }
  const type = unique(kind)
  const name = unique(kind[0]!.toLowerCase() + kind.slice(1))
  const template = kind === COMPOSITE_SOURCE ? compositeSourceClass : compositeFXClass
  const lines = [`${template(type)}\n\nconst ${name} = new ${type}(${context});`]
  return [append(document, program, lines.join('\n'))]
}

/** The lines of a node that needs more than a constructor, with the name that is free for it. */
function templateLines(type: TemplateType, name: string, context: string) {
  switch (type) {
    case 'MediaStreamAudioSourceNode':
      return [
        `const ${name} = new MediaStreamAudioSourceNode(${context}, {`,
        '  // the raw signal: a voice filter would change what is measured',
        '  mediaStream: await navigator.mediaDevices.getUserMedia({',
        '    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },',
        '  }),',
        '});',
      ]
    case 'MediaElementAudioSourceNode':
      return [
        `const ${name} = new MediaElementAudioSourceNode(${context}, {`,
        // CORS: else the browser mutes what an element takes in
        "  mediaElement: Object.assign(new Audio(), { crossOrigin: 'anonymous', loop: true, src: 'https://cdn.freesound.org/previews/73/73617_157342-lq.mp3' }),",
        '});',
        `${name}.mediaElement.play().catch(() => {});`,
      ]
    case 'AudioWorkletNode':
      // a processor that passes the sound on: the code of it is in the blob
      return [
        `await ${context}.audioWorklet.addModule(URL.createObjectURL(new Blob([\``,
        `registerProcessor('${name}', class extends AudioWorkletProcessor {`,
        '  process(inputs, outputs) {',
        '    inputs[0].forEach((channel, c) => outputs[0][c].set(channel));',
        '    return true;',
        '  }',
        '});',
        "`], { type: 'text/javascript' })));",
        `const ${name} = new AudioWorkletNode(${context}, '${name}');`,
      ]
    case 'Jig':
      return [
        '// A Jig is a plugin that is a URL: set it, then remove the slashes.',
        "// import { loadJig } from 'https://cdn.jsdelivr.net/npm/@wada-wada/plugins/index.min.js';",
        `// const ${name} = await loadJig(${context}, 'https://strandz.it/jig-essentials/plugins/jigdelay/');`,
      ]
    case 'Wam':
      return [
        '// A Web Audio Module: set the URL of its index.js, then remove the slashes.',
        "// import { initializeWamHost } from 'https://cdn.jsdelivr.net/npm/@webaudiomodules/sdk@0.0.12/dist/index.js';",
        `// const [groupId] = await initializeWamHost(${context});`,
        "// const { default: Module } = await import('https://example.com/plugin/index.js');",
        `// const ${name} = (await Module.createInstance(groupId, ${context})).audioNode;`,
      ]
  }
}

function addTemplate(
  document: string,
  program: Program,
  context: string,
  type: TemplateType,
): Change[] {
  const bases: Record<TemplateType, string> = {
    MediaStreamAudioSourceNode: 'microphone',
    MediaElementAudioSourceNode: 'element',
    AudioWorkletNode: 'worklet',
    Jig: 'jig',
    Wam: 'wam',
  }
  let name = bases[type]
  for (let i = 2; program.names.has(name); i++) name = `${bases[type]}${i}`
  return [append(document, program, templateLines(type, name, context).join('\n'))]
}

function add(document: string, program: Program, nodeType: NodeType | CompositeType): Change[] {
  const context = audioContext(program)
  if (!context) refuse('there is no `const … = new AudioContext()` at the top level')
  if (nodeType === COMPOSITE_FX || nodeType === COMPOSITE_SOURCE)
    return addComposite(document, program, context!.name, nodeType)
  if (!(nodeType in TYPES))
    return addTemplate(document, program, context!.name, nodeType as TemplateType)
  const [base, starts, options]: readonly [string, boolean, string?] = TYPES[nodeType as NodeType]
  let name: string = base
  for (let i = 2; program.names.has(name); i++) name = `${base}${i}`
  const given = options ? `, ${options}` : ''
  const lines = [`const ${name} = new ${nodeType}(${context!.name}${given});`]
  if (starts) lines.push(`${name}.start();`)
  return [append(document, program, lines.join('\n'))]
}

function set(document: string, { field, value }: Extract<Edit, { type: 'set' }>): Change[] {
  if (field.min !== undefined && value < field.min) refuse(`must be at least ${field.min}`)
  if (field.nonZero && value === 0) refuse("an exponential ramp can't reach 0")
  let text = number(value)
  // `a-5` must not become `a--3`, nor `-3 ** 2`
  const before = document.slice(0, field.start).trimEnd()
  const after = document.slice(field.end).trimStart()
  if (value < 0 && (before.endsWith('-') || after.startsWith('**'))) text = `(${text})`
  return [{ from: field.start, to: field.end, insert: text }]
}

function setParam(
  document: string,
  graph: Graph,
  { node: id, param, value }: Extract<Edit, { type: 'setParam' }>,
): Change[] {
  // the parameter of a module is not in the text: there is nothing to change in it
  if (isModule(graph.nodes.find((n) => n.id === id))) return []
  const editing = paramEditing(document, graph, id, param)
  if (editing.main) return set(document, { type: 'set', field: editing.main, value })
  if (!editing.addable) refuse(editing.reason ?? "can't be set")
  const node = nodeOf(graph, id)
  const { statement, name } = declarationOf(parseProgram(document), node.source!)!
  const target =
    node.type === 'AudioWorkletNode'
      ? `${name}.parameters.get(${JSON.stringify(param)})`
      : `${name}.${param}`
  // a line that an earlier edit added is changed, not added again: the one that runs last wins
  const last = lastWrite(document, target)
  if (last) {
    const from = last.index + last[0].indexOf('=') + 2
    return [{ from, to: from + last[1]!.length, insert: number(value) }]
  }
  return [insertAfter(document, statement, `${target}.value = ${number(value)};`)]
}

/** The last line at the start of a line that sets `target.value` to a number, as an edit writes it. */
function lastWrite(document: string, target: string) {
  const written = new RegExp(
    `^${escaped(target)}\\.value = (-?[\\d.]+(?:e[+-]?\\d+)?);[ \\t]*$`,
    'gim',
  )
  return [...document.matchAll(written)].at(-1)
}

/**
 * The number that a line `name.param.value = 0.3;` at the start of a line sets, the last of
 * them: what an edit wrote for a param that the graph does not know, such as one of a composite.
 */
export function lastWrittenValue(document: string, name: string, param: string) {
  const found = lastWrite(document, `${name}.${param}`)
  return found ? Number(found[1]) : undefined
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function setProp(
  document: string,
  graph: Graph,
  { node: id, prop, value }: Extract<Edit, { type: 'setProp' }>,
): Change[] {
  // how an analyser shows what it hears is the view's, and is kept in the block
  if (prop === 'mode' && nodeOf(graph, id).type === 'AnalyserNode') {
    if (value !== 'wave' && value !== 'spectrum') refuse('an analyser shows a wave or a spectrum')
    return arrange(document, ({ analysers }) => {
      if (value === 'spectrum') analysers[id] = { mode: 'spectrum' }
      else delete analysers[id]
    })
  }
  const editing = propEditing(document, graph, id, prop)
  const { main } = editing
  if (!main && !editing.addable) refuse(editing.reason ?? "can't be set")
  // in the quotes that are there
  const quoted = (text: string) =>
    main && document[main.start] === "'" ? `'${text}'` : JSON.stringify(text)
  const text =
    typeof value === 'number'
      ? number(value)
      : typeof value === 'string'
        ? quoted(value)
        : String(value)
  if (main) {
    if (typeof value === 'number')
      return set(document, { type: 'set', field: { ...main, value: Number(main.value) }, value })
    return [{ from: main.start, to: main.end, insert: text }]
  }
  const node = nodeOf(graph, id)
  const program = parseProgram(document)
  if (constructorProps.includes(prop)) return inConstructor(document, program, node, prop, text)
  const { statement, name } = declarationOf(program, node.source!)!
  return [insertAfter(document, statement, `${name}.${prop} = ${text};`)]
}

/** A property that the constructor takes, written into the call that makes the node. */
function inConstructor(
  document: string,
  program: Program,
  node: GraphNode,
  prop: string,
  text: string,
): Change[] {
  const creation = program.at(node.source!.start, node.source!.end)
  if (creation?.type === 'CallExpression') {
    // `ctx.createChannelSplitter()`: the count is its one argument
    const close = document.lastIndexOf(')', creation.end)
    return [{ from: close, to: close, insert: text }]
  }
  if (creation?.type !== 'NewExpression') refuse(`${node.id} is not made by a constructor`)
  const [context, options] = creation.arguments as AnyNode[]
  const entry = `${prop}: ${text}`
  if (!context) refuse('the constructor has no context')
  if (!options) return [{ from: context.end, to: context.end, insert: `, { ${entry} }` }]
  if (options.type !== 'ObjectExpression') refuse("the options can't be followed")
  const first = options.properties[0]
  return first
    ? [{ from: first.start, to: first.start, insert: `${entry}, ` }]
    : [{ from: options.start, to: options.end, insert: `{ ${entry} }` }]
}

/** Edits of the metadata blocks. */
function arranging(
  document: string,
  edit: Extract<Edit, { type: 'move' | 'place' | 'group' | 'ungroup' }>,
) {
  return arrange(document, ({ nodes, cells, groups, collapsed }) => {
    if (edit.type === 'move')
      for (const [id, { x, y }] of Object.entries(edit.positions))
        nodes[id] = { x: Math.round(x), y: Math.round(y) }
    else if (edit.type === 'place') {
      const into = edit.collapsed ? collapsed : cells
      if (!Object.keys(edit.cells).length) for (const id of Object.keys(into)) delete into[id]
      else Object.assign(into, edit.cells)
    } else if (edit.type === 'group') {
      without(groups, edit.members)
      groups[edit.name] = { ...groups[edit.name], members: edit.members }
    } else delete groups[edit.name]
  })
}

/** Takes a node out of the code, and out of the metadata blocks. */
function removeAndForget(document: string, program: Program, graph: Graph, node: string): Change[] {
  const removed = removeNode(document, program, graph, node)
  const { meta } = readMeta(document)
  const listed =
    tipsPointAt(meta, node) ||
    Object.values(meta?.infos ?? {}).some((info) => info.to?.includes(node)) ||
    Object.values(meta?.sliders ?? {}).some((s) => s.to === node) ||
    [meta?.nodes, meta?.cells, meta?.collapsed, meta?.analysers].some((list) => list?.[node]) ||
    Object.values(meta?.groups ?? {}).some((g) => g.members.includes(node))
  if (!listed) return removed
  const forget = arrange(
    document,
    ({ nodes, cells, groups, collapsed, analysers, tips, infos, sliders }) => {
      forgetTips(tips, node)
      forgetInfos(infos, node)
      forgetSliders(sliders, node)
      delete collapsed[node]
      delete analysers[node]
      delete nodes[node]
      delete cells[node]
      without(groups, [node])
    },
  )
  return [...removed, ...forget]
}

function changes(document: string, graph: Graph, edit: Edit): Change[] {
  const events = eventChanges(document, graph, edit)
  if (events) return events
  switch (edit.type) {
    case 'move':
    case 'place':
    case 'group':
    case 'ungroup':
      return arranging(document, edit)
    case 'set':
      return set(document, edit)
    case 'setParam':
      return setParam(document, graph, edit)
    case 'setProp':
      return setProp(document, graph, edit)
    case 'setState':
      return setState(document, graph, edit.node, edit.state)
  }
  const program = parseProgram(document)
  switch (edit.type) {
    case 'importClips':
      // always an edit of events, which were made above
      return events ?? []
    case 'add':
      return add(document, program, edit.nodeType as NodeType | CompositeType)
    case 'connect':
      return connect(document, program, graph, edit)
    case 'disconnect':
      return graph.edges.find((e) => e.id === edit.edge)?.kind === 'event'
        ? disconnectNotes(document, program, graph, edit.edge)
        : disconnect(document, program, graph, edit.edge)
    case 'delete':
      return removeAndForget(document, program, graph, edit.node)
    case 'paste':
      return pasteSnippet(document, edit.text).changes
  }
}

/**
 * Why a node or cable can't be removed, or nothing when it can. Cheap enough to
 * ask for each of them, as the document is parsed only once.
 */
export function removalReason(
  document: string,
  graph: Graph,
  edit: Extract<Edit, { type: 'delete' | 'disconnect' }>,
): string | undefined {
  try {
    changes(document, graph, edit)
  } catch (error) {
    return (error as Error).message
  }
}

/**
 * The changes an edit makes to the document the graph was made from. Throws an
 * Error saying why, when it can't be done.
 */
export function editChanges(document: string, graph: Graph, edit: Edit): Change[] {
  const result = changes(document, graph, edit)
  // a last guard: never hand out code that does not parse
  parseProgram(applyChanges(document, result))
  return result
}
