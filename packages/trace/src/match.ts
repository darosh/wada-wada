// Whether a playing document can take a new text by running only what the new text has more: the
// statements of the top level are matched by their text, and those left over are the additions.
// They run after all that ran before, so the edit is refused where that order would tell. Of the
// statements that are gone, a cable and a node can be taken back: the rest refuses the edit.
import { choicesOf } from '@wada-wada/graph'
import { parse, type Node } from 'acorn'
import { libraryOf } from '@wada-wada/graph'

// acorn's node union is awkward to walk generically
type AnyNode = Node & Record<string, any>

const children = (node: AnyNode): AnyNode[] =>
  Object.values(node)
    .flat()
    .filter((c): c is AnyNode => !!c && typeof (c as AnyNode).type === 'string')

interface Statement {
  text: string
  /** The names it declares for the statements after it. */
  declares: string[]
  /** Every name that it refers to, also in functions. */
  names: Set<string>
  /** The cables that it makes, when it makes no more than cables of plain names. */
  links?: Link[]
  /** The name that it declares a node of the browser for, that it can stop and cut off. */
  node?: string
  /** It starts, or sets something of, the node of this name. */
  of?: string
  /** The param or the type that it assigns. */
  sets?: { name: string; key: string; param: boolean }
  /** For a node that it declares: what its constructor is given by name. */
  given?: Given
  /** An import of the runtime, which a text that plays can get or lose. */
  runtime?: boolean
  /** `const x = f(…)`: the name and the function. */
  called?: { name: string; by: string }
  /** `const x = new C(…)`: the name and the class, which may be of the document. */
  instance?: { name: string; of: string }
  /**
   * For a class whose nodes can all be taken out, as it goes on by itself in no way: the names
   * that it uses and does not bind.
   */
  outside?: string[]
  /** The names it reads when it runs, and not only in a function. */
  uses: Set<string>
  /** The member it sets, as `gain.gain` of `gain.gain.value = 1`. */
  writes?: string
  /** The members that it reads or sets when it runs. */
  mentions: Set<string>
  /** Of a kind that does the same wherever it runs, so it may be added anywhere. */
  movable: boolean
  module: boolean
}

interface Link {
  from: string
  to: string
  /** `to`, and the output and input if given, as `connect` takes them. */
  args: string
}

interface Given {
  /** The class or factory, as `OscillatorNode`. */
  by: string
  /** The declaration without its options. */
  shell: string
  /** Each option as written, or nothing when running it again may do more than give a value. */
  written: Map<string, string | undefined>
  /** The options of the constructor, as written; none for one that is not a literal. */
  options: Map<string, string | undefined>
}

/** Methods of a param that set its value over time. */
const SCHEDULES = /^(set\w*AtTime|\w+RampToValueAtTime|cancel\w*)$/

const names = (pattern: AnyNode | null): string[] => {
  if (!pattern) return []
  if (pattern.type === 'Identifier') return [pattern.name]
  if (pattern.type === 'RestElement') return names(pattern.argument)
  if (pattern.type === 'AssignmentPattern') return names(pattern.left)
  if (pattern.type === 'ObjectPattern')
    return pattern.properties.flatMap((p: AnyNode) => names(p.value ?? p.argument))
  return pattern.elements?.flatMap(names) ?? []
}

/** `a.b.c`, or nothing when it is not a plain chain of names. */
const path = (node: AnyNode): string | undefined => {
  if (node.type === 'Identifier') return node.name
  if (node.type !== 'MemberExpression' || node.computed) return undefined
  const object = path(node.object)
  return object && `${object}.${node.property.name}`
}
const param = (member: string) =>
  member.endsWith('.value') ? member.slice(0, -'.value'.length) : member

/** What a statement reads when it runs: the bodies of functions run later. */
function read(node: AnyNode, uses: Set<string>, mentions: Set<string>) {
  if (/Function|ClassDeclaration|ClassExpression/.test(node.type)) return
  if (node.type === 'Identifier') return void uses.add(node.name)
  if (node.type === 'MemberExpression') {
    const found = path(node)
    if (found) mentions.add(param(found))
    read(node.object, uses, mentions)
    if (node.computed) read(node.property, uses, mentions)
    return
  }
  if (node.type === 'Property' && !node.computed) return read(node.value, uses, mentions)
  for (const child of children(node)) read(child, uses, mentions)
}

/** `a.connect(b)`, `a.start()`, or a chain of them. */
function patches(node: AnyNode): boolean {
  if (node.type === 'ChainExpression') return patches(node.expression)
  if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return false
  const { object, property } = node.callee
  if (!/^(connect|start|stop)$/.test(property.name)) return false
  return object.type === 'CallExpression' ? patches(object) : true
}

/** The names that `node` refers to: not those of properties. */
function referred(node: AnyNode, found = new Set<string>()) {
  if (node.type === 'Identifier') found.add(node.name)
  else if (node.type === 'MemberExpression' && !node.computed) referred(node.object, found)
  else if (node.type === 'Property' && !node.computed) referred(node.value, found)
  else for (const child of children(node)) referred(child, found)
  return found
}

/** The cables of `a.connect(b).connect(c)`, when each end is a plain name or member. */
function linksOf(node: AnyNode): Link[] | undefined {
  if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return undefined
  const { object, property } = node.callee
  const [target, ...rest] = node.arguments as AnyNode[]
  if (property.name !== 'connect' || !target) return undefined
  const before = object.type === 'CallExpression' ? linksOf(object) : []
  const from = object.type === 'CallExpression' ? before?.at(-1)?.to : path(object)
  const to = path(target)
  const plain = rest.every((a) => a.type === 'Literal' && typeof a.value === 'number')
  if (!before || !from || !to || !plain) return undefined
  return [...before, { from, to, args: [to, ...rest.map((a) => a.raw)].join(', ') }]
}

/** `const x = new GainNode(…)` or `ctx.createGain(…)`, not of a class of the document. */
function madeNode({ declarations }: AnyNode): string | undefined {
  const [{ id, init }, second] = declarations as AnyNode[]
  if (second || id.type !== 'Identifier' || !init) return undefined
  const made =
    init.type === 'NewExpression'
      ? !!init.callee.name?.endsWith('Node')
      : init.type === 'CallExpression' &&
        init.callee.type === 'MemberExpression' &&
        /^create(?!Buffer$|PeriodicWave$)[A-Z]/.test(init.callee.property.name)
  return made ? id.name : undefined
}

/** The node that a start, or a line that sets something of it, is about. */
function about(expression: AnyNode): string | undefined {
  if (expression.type === 'AssignmentExpression')
    return path(expression.left)?.includes('.') ? path(expression.left)!.split('.')[0] : undefined
  if (expression.type !== 'CallExpression' || expression.callee.type !== 'MemberExpression')
    return undefined
  const { object, property } = expression.callee
  if (property.name === 'start') return path(object)
  return SCHEDULES.test(property.name) ? path(object)?.split('.')[0] : undefined
}

/** What makes a class go on after it has run, so that taking out its nodes is not all. */
const GOES_ON =
  /^(setTimeout|setInterval|requestAnimationFrame|addEventListener|then|AudioWorklet\w*|MediaStream\w*)$/

function goesOn(node: AnyNode): boolean {
  if (node.type === 'Identifier') return GOES_ON.test(node.name)
  if (/^(Await|Import)Expression$/.test(node.type)) return true
  if (node.type === 'AssignmentExpression' && node.left.property?.name?.startsWith('on'))
    return true
  return children(node).some(goesOn)
}

/** The names that are bound somewhere inside `node`: parameters, variables, functions. */
function bound(node: AnyNode, found = new Set<string>()) {
  const patterns: (AnyNode | null)[] =
    node.type === 'VariableDeclarator' || node.type === 'FunctionDeclaration' ? [node.id] : []
  if (/Function/.test(node.type)) patterns.push(...node.params)
  for (const name of patterns.flatMap(names)) found.add(name)
  for (const child of children(node)) bound(child, found)
  return found
}

/** `const x = new C(…)`. */
function instanceOf({ declarations }: AnyNode): Statement['instance'] {
  const [{ id, init }, second] = declarations as AnyNode[]
  if (second || id.type !== 'Identifier' || init?.type !== 'NewExpression') return undefined
  return init.callee.type === 'Identifier' ? { name: id.name, of: init.callee.name } : undefined
}

/** What a constructor is given, or nothing when its options can't be told. */
function givenTo({ init }: AnyNode, source: string, whole: AnyNode): Given | undefined {
  const options = new Map<string, string | undefined>()
  const written = new Map<string, string | undefined>()
  const [first, found] = init.type === 'NewExpression' ? (init.arguments as AnyNode[]) : []
  const by: string = init.callee.name ?? ''
  const shell = found
    ? source.slice(whole.start, first!.end) + source.slice(found.end, whole.end)
    : source.slice(whole.start, whole.end)
  const given = { by, shell: shell.replace(/;$/, ''), options, written }
  if (!found) return given
  if (found.type !== 'ObjectExpression') return undefined
  for (const property of found.properties as AnyNode[]) {
    if (property.type !== 'Property' || property.computed) return undefined
    const { key, value } = property
    const name = key.name ?? key.value
    const text = source.slice(value.start, value.end)
    const literal =
      value.type === 'Literal' ||
      (value.type === 'UnaryExpression' && value.argument.type === 'Literal')
    options.set(name, literal ? text : undefined)
    // what calls something may do more than give a value when it runs again. A text that the
    // browser does not know would be ignored without a word, where a run says so.
    const known = typeof value.value !== 'string' || choicesOf(by, name)?.includes(value.value)
    written.set(name, plain(value) && known ? text : undefined)
  }
  return given
}

/** Whether an expression only reads names and calculates with them. */
function plain(node: AnyNode): boolean {
  if (node.type === 'Literal' || node.type === 'Identifier') return true
  if (node.type === 'UnaryExpression') return plain(node.argument)
  return node.type === 'BinaryExpression' && plain(node.left) && plain(node.right)
}

/** `gain.gain.value = …` or `osc.type = …`. */
function assigned(expression: AnyNode): Statement['sets'] {
  if (expression.type !== 'AssignmentExpression' || expression.operator !== '=') return undefined
  const [name, key, value, more] = path(expression.left)?.split('.') ?? []
  if (!name || !key || more) return undefined
  if (value === 'value') return { name, key, param: true }
  // what a handler does is not undone by taking it off
  return !value && !key.startsWith('on') ? { name, key, param: false } : undefined
}

/** The code that gives a param or property the value that it has without the line that is gone. */
function setBack({ name, key, param }: NonNullable<Statement['sets']>, kept: Statement[]) {
  const made = kept.find((s) => s.node === name)?.given
  const member = `${name}.${key}`
  // another line sets or reads it: what it should be now is not for one assignment to tell
  if (!made || kept.some((s) => s.writes === member || s.mentions.has(member))) return undefined
  const { options } = made
  if (param) {
    if (options.has(key) && options.get(key) === undefined) return undefined
    return `${member}.value = ${options.get(key) ?? `${member}.defaultValue`}`
  }
  // a wave makes the type `custom`, which can't be assigned
  const wave =
    options.has('periodicWave') || kept.some((s) => s.mentions.has(`${name}.setPeriodicWave`))
  // what a property was before it was first assigned is kept by what runs
  return key === 'type' && wave ? undefined : `__w.setBack(${name}, '${key}')`
}

/**
 * The same for a param of a node that a class of the document made: what the constructor left is
 * not in the text, so what runs keeps it.
 */
function asMade(
  { name, key, param }: NonNullable<Statement['sets']>,
  kept: Statement[],
  old: Statement[],
) {
  const of = kept.find((s) => s.instance?.name === name)?.instance!.of
  // only of a node is it kept
  const node = old.some(
    (s) => s.declares.includes(of ?? '') && /^class \w+ extends \w+Node\b/.test(s.text),
  )
  const member = `${name}.${key}`
  if (!param || !node || kept.some((s) => s.writes === member || s.mentions.has(member)))
    return undefined
  return `__w.setBack(${name}, '${key}')`
}

/** What a script gets of wada-wada is under two names: the library of patterns, and the plugins. */
const RUNTIME = new Set(['runtime', 'plugins'])

/** What of the runtime makes a clip. */
const MAKES_CLIPS = new Set(['play', 'clip'])

/** `const x = f(…)`. */
function calledBy({ declarations }: AnyNode): Statement['called'] {
  const [{ id, init }, second] = declarations as AnyNode[]
  if (second || id.type !== 'Identifier' || init?.type !== 'CallExpression') return undefined
  return init.callee.type === 'Identifier' ? { name: id.name, by: init.callee.name } : undefined
}

/** An import of what a script gets of wada-wada, by its name or by its address. */
const isRuntimeImport = (node: AnyNode) =>
  node.type === 'ImportDeclaration' && RUNTIME.has(libraryOf(node.source.value) ?? '')

function statement(node: AnyNode, source: string): Statement {
  const uses = new Set<string>()
  const mentions = new Set<string>()
  const found: Statement = {
    text: source.slice(node.start, node.end).replace(/;$/, ''),
    declares: [],
    names: referred(node),
    uses,
    mentions,
    movable: false,
    module: /^(Import|Export)/.test(node.type),
  }
  if (isRuntimeImport(node)) {
    found.runtime = true
    found.module = false
    found.movable = true
    found.declares = node.specifiers.map((s: AnyNode) => s.local.name)
    // what it imports are not uses of what it declares
    found.names = new Set()
    return found
  }
  if (node.type === 'VariableDeclaration') {
    found.called = calledBy(node)
    found.declares = node.declarations.flatMap((d: AnyNode) => names(d.id))
    for (const { init } of node.declarations) if (init) read(init, uses, mentions)
    found.instance = instanceOf(node)
    found.node = madeNode(node)
    if (found.node) found.given = givenTo(node.declarations[0], source, node)
    found.movable = true
    return found
  }
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
    found.declares = [node.id.name]
    found.movable = true
    if (node.type === 'ClassDeclaration' && !goesOn(node)) {
      // what it uses of what is around it
      const own = bound(node)
      found.outside = [...found.names].filter((name) => !own.has(name))
    }
    return found
  }
  const expression: AnyNode | undefined =
    node.type === 'ExpressionStatement' ? node.expression : undefined
  if (!expression) {
    read(node, uses, mentions)
    return found
  }
  found.links = linksOf(expression)
  found.of = about(expression)
  found.sets = assigned(expression)
  if (patches(expression)) {
    // what a cable or a start reads does not change with a value
    read(expression, uses, new Set())
    found.movable = true
    return found
  }
  read(expression, uses, mentions)
  if (expression.type === 'AssignmentExpression') {
    const set = path(expression.left)
    if (set?.includes('.')) {
      found.writes = param(set)
      found.movable = expression.operator === '='
    }
  } else if (
    expression.type === 'CallExpression' &&
    expression.callee.type === 'MemberExpression' &&
    SCHEDULES.test(expression.callee.property.name)
  ) {
    found.writes = path(expression.callee.object)
    found.movable = !!found.writes
  }
  return found
}

function statementsOf(source: string) {
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module' })
  return (ast.body as AnyNode[])
    .filter((n) => n.type !== 'EmptyStatement')
    .map((n) => statement(n, source))
}

/**
 * The code that takes back what the statements that are gone did, or why that can't be done.
 * `kept` are the statements that are still there, `next` all of the new text.
 */
/** The names of the runtime that make a clip, as the text has them. */
const clipMakers = (statements: Statement[]) =>
  new Set(
    statements.flatMap((s) => (s.runtime ? s.declares.filter((n) => MAKES_CLIPS.has(n)) : [])),
  )

const clipsGone = (gone: Statement[], old: Statement[]) => {
  const makers = clipMakers(old)
  return gone.flatMap((s) => (s.called && makers.has(s.called.by) ? [s.called.name] : []))
}

/** A name of an import that is gone, which the text still uses and no other import brings. */
function lostImport(gone: Statement[], next: Statement[]) {
  const imported = new Set(next.flatMap((s) => (s.runtime ? s.declares : [])))
  const lost = gone.flatMap((s) => (s.runtime ? s.declares : []))
  return lost.find((name) => !imported.has(name) && next.some((s) => s.names.has(name)))
}

/** The names that statements declare. */
const declared = (statements: Statement[]) => new Set(statements.flatMap((s) => s.declares))

/**
 * Why what goes can't: nothing may name a node or class that goes, unless the new text makes
 * another of that name, nor an import.
 */
function blocked(leaving: string[], gone: Statement[], kept: Statement[], next: Statement[]) {
  const unmet = lostImport(gone, next)
  if (unmet) return `an import was removed, and '${unmet}' is still used`
  const brought = declared(next)
  const used = (statements: Statement[], name: string) => statements.some((s) => s.names.has(name))
  const name = leaving.find((n) => used(kept, n) || (!brought.has(n) && used(next, n)))
  return name && `a statement was changed or removed, and '${name}' is still used`
}

function takenBack(
  gone: Statement[],
  kept: Statement[],
  next: Statement[],
  old: Statement[],
  leaving: readonly string[],
): { reason: string } | Pick<Extension, 'undo' | 'after' | 'dropped'> {
  const refused = (s: Statement) => ({
    reason: `a statement was changed or removed: ${s.text.split('\n')[0]}`,
  })
  const classes = new Set(old.flatMap((s) => (/^class\b/.test(s.text) ? s.declares : [])))
  const own = (s: Statement) => classes.has(s.instance?.of ?? '')
  // a class that uses nothing else of the document: what it makes is its own
  const top = new Set(old.flatMap((s) => s.declares))
  const apart = new Set(
    old.flatMap((s) =>
      s.outside?.every((name) => s.declares.includes(name) || !top.has(name)) ? s.declares : [],
    ),
  )
  const browsers = gone.flatMap((s) => (s.node && !own(s) ? [s.node] : []))
  const instances = gone.flatMap((s) =>
    own(s) && apart.has(s.instance!.of) ? [s.instance!.name] : [],
  )
  const dropped = gone.flatMap((s) => (/^class\b/.test(s.text) ? s.declares : []))
  const clips = clipsGone(gone, old)
  const instruments = gone.flatMap((s) => s.declares.filter((name) => leaving.includes(name)))
  const nodes = [...browsers, ...instances, ...clips, ...instruments]
  const why = blocked([...nodes, ...dropped], gone, kept, next)
  if (why) return { reason: why }
  const undo: string[] = []
  for (const s of gone) {
    if (s.runtime) continue
    if (s.declares.some((name) => nodes.includes(name) || dropped.includes(name))) continue
    if (s.of && nodes.includes(s.of)) continue
    if (!s.links) {
      const back =
        s.sets &&
        (setBack(
          s.sets,
          kept.filter((k) => !own(k)),
        ) ??
          asMade(s.sets, kept, old))
      if (!back) return refused(s)
      undo.push(back)
      continue
    }
    for (const { from, to, args } of s.links) {
      // cut off with its node
      if (nodes.includes(from)) {
        undo.push(`${from}.disconnect(${args})`)
        continue
      }
      // a line that stays may make the same cable
      const [a, b] = [from.split('.')[0]!, to.split('.')[0]!]
      const again = kept.some(
        (k) =>
          k.names.has(a) && k.names.has(b) && /\.connect\(/.test(k.text) && !isOther(k, from, to),
      )
      if (again) return refused(s)
      undo.push(`${from}.disconnect(${args})`)
    }
  }
  for (const name of browsers) undo.push(`${name}.stop?.()`, `${name}.disconnect()`)
  for (const name of instances) undo.push(`__w.unmake(${name})`)
  for (const name of clips) undo.push(`__w.unclip(${name}, ${JSON.stringify(name)})`)
  for (const name of instruments) undo.push(`__w.uninstrument(${JSON.stringify(name)})`)
  // not what else may have the name now, which has no such `stop`
  const makers = clipMakers(next)
  const again = new Set(
    next.flatMap((s) => (s.called && makers.has(s.called.by) ? [s.called.name] : [])),
  )
  const after = clips
    .filter((name) => again.has(name))
    .map((name) => `__w.restop(${JSON.stringify(name)}, ${name})`)
  return { undo: [...new Set(undo)], after, dropped: instruments }
}

/** A statement whose cables are all known, and none of them between the two. */
const isOther = ({ links }: Statement, from: string, to: string) =>
  !!links && links.every((l) => l.from !== from || l.to !== to)

export interface Extension {
  /** For each statement of the new text, the one of the old that it is, or none: it is added. */
  from: (number | undefined)[]
  /** For each statement of the new text, its place in the order that they run in. */
  ranks: number[]
  /** Statements that take back what those that are gone did, to run before the added ones. */
  undo: string[]
  /** The names that the added statements declare. */
  declares: string[]
  /** Statements to run after the added ones. */
  after: string[]
  /** Statements that are kept with other options: their numbers are not those they had. */
  reshaped: number[]
  /** Those of the instruments to let go whose declaration is gone, and so is taken back. */
  dropped: string[]
}

/** The old statement that each new one is: the first of the same text that is not taken. */
function match(old: Statement[], next: Statement[]) {
  const free = new Map<string, number[]>()
  for (const [i, { text }] of old.entries()) free.set(text, [...(free.get(text) ?? []), i])
  return next.map(({ text }) => free.get(text)?.shift())
}

/** A name that a statement reads and that the text declares only below it. */
function early(next: Statement[]) {
  const later = new Set(next.flatMap((s) => s.declares))
  for (const s of next) {
    if (/^(function|class)\b/.test(s.text)) for (const name of s.declares) later.delete(name)
  }
  for (const s of next) {
    const found = [...s.uses].find((name) => later.has(name))
    if (found) return found
    for (const name of s.declares) later.delete(name)
  }
  return undefined
}

/** A member whose writes and reads are not in the text in the order that they run in. */
function misordered(next: Statement[], ranks: number[]) {
  for (const [a, { writes }] of next.entries()) {
    if (!writes) continue
    for (const [b, other] of next.entries()) {
      if (a === b || (other.writes !== writes && !other.mentions.has(writes))) continue
      if (a < b !== ranks[a]! < ranks[b]!) return writes
    }
  }
  return undefined
}

/** The params that a node of the browser can have as an option, and that have a default. */
const PARAMS = new Set(
  'frequency detune gain Q delayTime pan offset threshold knee ratio attack release playbackRate positionX positionY positionZ orientationX orientationY orientationZ'.split(
    ' ',
  ),
)

/**
 * The other options that a node can be given while it plays. One that is not here, as
 * `maxDelayTime`, may be only for the constructor, and giving it would do nothing without a word.
 */
const PROPS = new Set(
  'type oversample curve normalize fftSize smoothingTimeConstant minDecibels maxDecibels channelCount channelCountMode channelInterpretation loop loopStart loopEnd panningModel distanceModel refDistance maxDistance rolloffFactor coneInnerAngle coneOuterAngle coneOuterGain'.split(
    ' ',
  ),
)

/**
 * What a property is when the constructor is not given it, as code. Those of the channels are not
 * here, as they differ from node to node.
 */
const DEFAULTS: Record<string, string> = {
  'OscillatorNode.type': "'sine'",
  'BiquadFilterNode.type': "'lowpass'",
  oversample: "'none'",
  curve: 'null',
  fftSize: '2048',
  smoothingTimeConstant: '0.8',
  minDecibels: '-100',
  maxDecibels: '-30',
  loop: 'false',
  loopStart: '0',
  loopEnd: '0',
  panningModel: "'equalpower'",
  distanceModel: "'inverse'",
  refDistance: '1',
  maxDistance: '10000',
  rolloffFactor: '1',
  coneInnerAngle: '360',
  coneOuterAngle: '360',
  coneOuterGain: '0',
}

/** The code that gives a node that plays the options that its declaration has now. */
function reoption(was: Given, now: Given, name: string, kept: Statement[], known: Set<string>) {
  const code: string[] = []
  for (const key of new Set([...was.written.keys(), ...now.written.keys()])) {
    const value = now.written.get(key)
    if (now.written.has(key) && value === was.written.get(key) && value !== undefined) continue
    const member = `${name}.${key}`
    // a line that sets it runs after the constructor, and has the last word
    if (kept.some((s) => s.writes === member || s.mentions.has(member))) return undefined
    // a wave that a line sets makes the type, too
    if (key === 'type' && kept.some((s) => s.mentions.has(`${name}.setPeriodicWave`)))
      return undefined
    if (now.written.has(key)) {
      if (!PARAMS.has(key) && !PROPS.has(key)) return undefined
      // a name that only the new text declares is not there yet
      const names = value?.match(/(?<![\w$.'"])[A-Za-z_$][\w$]*(?![\w$'"])/g) ?? []
      if (value === undefined || !names.every((n) => known.has(n))) return undefined
      code.push(`__w.assign(${name}, ${JSON.stringify(key)}, ${value})`)
    } else if (PARAMS.has(key)) code.push(`__w.unassign(${name}, ${JSON.stringify(key)})`)
    else {
      const back = DEFAULTS[`${now.by}.${key}`] ?? DEFAULTS[key]
      if (back === undefined) return undefined
      code.push(`__w.assign(${name}, ${JSON.stringify(key)}, ${back})`)
    }
  }
  return code
}

/**
 * Takes a node whose options are all that changed as the same one, which is given them. `from` gets
 * the old statement for it.
 */
function reoptioned(old: Statement[], next: Statement[], from: (number | undefined)[]) {
  const known = new Set(old.flatMap((s) => s.declares))
  // a class of the document may do anything with its options, also one named as a node
  const classes = new Set(old.flatMap((s) => (/^class\b/.test(s.text) ? s.declares : [])))
  const code: string[] = []
  const reshaped: number[] = []
  for (const [j, now] of next.entries()) {
    if (from[j] !== undefined || !now.node || !now.given || classes.has(now.instance?.of ?? ''))
      continue
    const i = old.findIndex(
      (s, i) => s.node === now.node && s.given?.shell === now.given!.shell && !from.includes(i),
    )
    if (i < 0) continue
    const kept = next.filter((s) => s !== now)
    const found = reoption(old[i]!.given!, now.given, now.node, kept, known)
    if (!found) continue
    from[j] = i
    reshaped.push(j)
    code.push(...found)
  }
  return { code, reshaped }
}

/**
 * `ranks` is the order that the statements of `before` ran in, which is not that of its text once
 * something was added in the middle. `leaving` are the instruments that the new text does not
 * have. A string says why the document is to be run again.
 */
export function planExtension(
  before: string,
  ranks: readonly number[],
  after: string,
  leaving: readonly string[] = [],
): Extension | { reason: string } {
  let old: Statement[]
  let next: Statement[]
  try {
    old = statementsOf(before)
    next = statementsOf(after)
  } catch (error) {
    return { reason: `the new text does not parse: ${(error as Error).message}` }
  }
  const from = match(old, next)
  const options = reoptioned(old, next, from)
  const kept = next.filter((_, i) => from[i] !== undefined)
  const gone = old.filter((_, i) => !from.includes(i))
  const back = takenBack(gone, kept, next, old, leaving)
  if ('reason' in back) return back
  const added = next.filter((_, i) => from[i] === undefined)
  const makers = clipMakers(next)
  for (const s of next) if (s.called && makers.has(s.called.by)) s.movable = true
  if (added.some((s) => s.module)) return { reason: 'an import or export was added' }
  const end = from.findLastIndex((i) => i !== undefined)
  if (next.some((s, i) => from[i] === undefined && !s.movable && i < end))
    return { reason: 'a statement of this kind can be added only at the end' }
  const name = early(next)
  if (name) return { reason: `'${name}' is used above the line that declares it` }
  let rank = Math.max(-1, ...ranks)
  const order = from.map((i) => (i === undefined ? ++rank : ranks[i]!))
  const member = misordered(next, order)
  if (member) return { reason: `the text sets '${member}' in another order than it would run` }
  const declares = added.flatMap((s) => s.declares)
  const { code, reshaped } = options
  const { undo, after: then, dropped } = back
  return { from, ranks: order, undo: [...undo, ...code], after: then, reshaped, declares, dropped }
}
