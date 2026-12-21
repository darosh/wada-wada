// Whether a playing document can take a new text by running only what the new text has more: the
// statements of the top level are matched by their text, and those left over are the additions.
// They run after all that ran before, so the edit is refused where that order would tell.
import { parse, type Node } from 'acorn'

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
const param = (member: string) => member.replace(/\.value$/, '')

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

function statement(node: AnyNode, source: string): Statement {
  const uses = new Set<string>()
  const mentions = new Set<string>()
  const found: Statement = {
    text: source.slice(node.start, node.end).replace(/;$/, ''),
    declares: [],
    uses,
    mentions,
    movable: false,
    module: /^(Import|Export)/.test(node.type),
  }
  if (node.type === 'VariableDeclaration') {
    found.declares = node.declarations.flatMap((d: AnyNode) => names(d.id))
    for (const { init } of node.declarations) if (init) read(init, uses, mentions)
    found.movable = true
    return found
  }
  if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
    found.declares = [node.id.name]
    found.movable = true
    return found
  }
  const expression: AnyNode | undefined =
    node.type === 'ExpressionStatement' ? node.expression : undefined
  if (!expression) {
    read(node, uses, mentions)
    return found
  }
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

export interface Extension {
  /** For each statement of the new text, the one of the old that it is, or none: it is added. */
  from: (number | undefined)[]
  /** For each statement of the new text, its place in the order that they run in. */
  ranks: number[]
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

/**
 * `ranks` is the order that the statements of `before` ran in, which is not that of its text once
 * something was added in the middle. A string says why the document is to be run again.
 */
export function planExtension(
  before: string,
  ranks: readonly number[],
  after: string,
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
  if (from.filter((i) => i !== undefined).length < old.length) {
    const gone = old.find((_, i) => !from.includes(i))!
    return { reason: `a statement was changed or removed: ${gone.text.split('\n')[0]}` }
  }
  const added = next.filter((_, i) => from[i] === undefined)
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
  return { from, ranks: order }
}
