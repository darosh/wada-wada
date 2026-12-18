// Nodes as text, for the clipboard: a snippet is the code that makes some nodes and
// connects them to each other, followed by a `@wada` block with their cells. It is plain
// code, so it also pastes into an editor, and code from anywhere pastes as a snippet.
import { applyChanges, type Change } from './changes.ts'
import { isEventNode, type Graph, type GraphNode } from './model.ts'
import { readMeta, stripMeta, writeMeta, type NodeCell } from './meta.ts'
import { declarationOf } from './params.ts'
import { children, parseProgram, type AnyNode, type Program } from './program.ts'
import { append, audioContext, refuse, remove } from './text.ts'

type Cell = [number, number]

export interface Snippet {
  /** The text for the clipboard. Empty when no node could be taken. */
  text: string
  /** The nodes in it. */
  ids: string[]
  /** Selected nodes that were left out, with why. */
  skipped: { id: string; why: string }[]
}

export interface Pasted {
  changes: Change[]
  /** The ids that the new nodes are going to have. */
  ids: string[]
  /** Their cells relative to each other, starting at 0, 0. */
  cells: Record<string, Cell>
}

/** Nodes of a snippet are not too many to be taken for a document by mistake. */
const MAX_TEXT = 200_000

/** Every identifier below a node, the node included. */
function identifiersIn(node: AnyNode): AnyNode[] {
  const found: AnyNode[] = node.type === 'Identifier' ? [node] : []
  for (const child of children(node)) found.push(...identifiersIn(child))
  return found
}

/** An identifier that is a name of a property, which no variable is behind. */
function isName(program: Program, identifier: AnyNode) {
  const parent = program.parent(identifier)
  if (!parent) return false
  if (parent.type === 'MemberExpression') return parent.property === identifier && !parent.computed
  if (parent.type === 'Property' || parent.type === 'MethodDefinition')
    return parent.key === identifier && !parent.computed && !parent.shorthand
  if (parent.type === 'LabeledStatement' || parent.type.endsWith('Specifier')) return true
  return false
}

/** The identifiers of the uses of variables and globals: no names of properties. */
const usesIn = (program: Program, node: AnyNode) =>
  identifiersIn(node).filter((identifier) => !isName(program, identifier))

/** The variable of the top level that an identifier is of. */
function topOf(program: Program, identifier: AnyNode) {
  const variable = program.variable(identifier)
  return variable && program.top.get(variable.name) === variable ? variable : undefined
}

/** The statement of the top level that has a node in it. */
function topLevelOf(program: Program, node: AnyNode): AnyNode {
  let at = node
  while (at.type !== 'Program' && !program.body.includes(at)) at = program.parent(at)!
  return at
}

const unique = <T extends { start: number }>(nodes: T[]) => [
  ...new Map(nodes.map((n) => [n.start, n])).values(),
]

const methodOf = (node: AnyNode): string | undefined =>
  node.type === 'MemberExpression' && !node.computed ? node.property.name : undefined

/**
 * The statements that make a helper of a node, such as `const BASE = 220`, in order: only
 * constants made of literals, other such constants and globals can go along.
 */
function helperStatements(
  program: Program,
  name: string,
  isNode: (name: string) => boolean,
  seen = new Set<string>(),
): AnyNode[] | undefined {
  if (seen.has(name)) return []
  seen.add(name)
  const variable = program.top.get(name)
  const declarator =
    variable?.defs.length === 1 ? (variable.defs[0]!.node as unknown as AnyNode) : undefined
  if (declarator?.type !== 'VariableDeclarator' || declarator.id.type !== 'Identifier') return
  const statement = program.parent(declarator)!
  if (statement.kind !== 'const' || statement.declarations.length > 1) return
  if (!program.body.includes(statement) || !declarator.init) return
  const result: AnyNode[] = []
  for (const use of usesIn(program, declarator.init)) {
    const top = topOf(program, use)
    if (!top) continue
    if (isNode(top.name)) return
    const more = helperStatements(program, top.name, isNode, seen)
    if (!more) return
    result.push(...more)
  }
  return [...result, statement]
}

type Taken = Map<string, { name: string; statement: AnyNode; context?: string }>

/** The nodes of the ids that are a `const` of the top level, and why the others are not. */
function takeNodes(
  program: Program,
  graph: Graph,
  ids: readonly string[],
  skip: (id: string, why: string) => void,
) {
  let withDestination = false
  const taken: Taken = new Map()
  for (const id of new Set(ids)) {
    const node = graph.nodes.find((n) => n.id === id)
    // the cables are not taken: the ones between nodes of the snippet are
    if (!node) continue
    if (node.type === 'AudioDestinationNode') {
      withDestination = true
      continue
    }
    const why = whyNot(program, node)
    if (typeof why === 'string') {
      skip(id, why)
      continue
    }
    const creation = program.at(why.source.start, why.source.end)
    const owner =
      creation?.type === 'NewExpression' ? creation.arguments[0] : creation?.callee?.object
    taken.set(why.found.name, {
      name: why.found.name,
      statement: why.found.statement,
      context: owner?.type === 'Identifier' ? owner.name : undefined,
    })
  }
  return { taken, withDestination }
}

/** Why a node can't be taken, or where its line is. */
function whyNot(program: Program, node: GraphNode) {
  if (isEventNode(node) || node.id.includes(':')) return 'it is not made by a line of code'
  if (node.group) return 'it is part of a library object'
  const source = node.source
  const found = source && declarationOf(program, source)
  if (!source || !found) return 'it is not a `const` of the top level'
  if (found.statement.declarations.length > 1) return 'it is declared together with other variables'
  return { source, found }
}

/** The statements of the snippet: the nodes, what they need, and the lines that connect them. */
function statementsOf(
  program: Program,
  taken: Taken,
  needs: (statement: AnyNode, own?: string) => AnyNode[] | string,
) {
  const statements = new Set<AnyNode>()
  for (const [name, { statement }] of taken) {
    statements.add(statement)
    for (const helper of needs(statement, name) as AnyNode[]) statements.add(helper)
    const variable = program.top.get(name)!
    for (const { identifier } of variable.references) {
      const at = topLevelOf(program, identifier as unknown as AnyNode)
      if (at === statement || statements.has(at) || at.type !== 'ExpressionStatement') continue
      const result = needs(at)
      if (typeof result === 'string') continue
      // `a.connect(b)` is in when both are: `needs` knows the others
      statements.add(at)
      for (const helper of result) statements.add(helper)
    }
  }
  return statements
}

/** The code that makes some nodes, with the connections between them, and where they are. */
export function snippetOf(
  document: string,
  graph: Graph,
  ids: readonly string[],
  cells: Readonly<Record<string, NodeCell>> = {},
): Snippet {
  const program = parseProgram(document)
  const skipped: Snippet['skipped'] = []
  const skip = (id: string, why: string) => skipped.push({ id, why })

  /** Variable name of each node of the graph that is a `const` of the top level. */
  const named = new Map<string, string>()
  for (const node of graph.nodes) {
    const found = node.source && !node.group && declarationOf(program, node.source)
    if (found) named.set(found.name, node.id)
  }
  const isNode = (name: string) => named.has(name)

  const { taken, withDestination } = takeNodes(program, graph, ids, skip)
  const contexts = new Set([...taken.values()].flatMap((t) => (t.context ? [t.context] : [])))

  /** What a statement needs of the top level, or why it can't go: other nodes are not there. */
  function needs(statement: AnyNode, own?: string): AnyNode[] | string {
    const helpers: AnyNode[] = []
    for (const use of usesIn(program, statement)) {
      const top = topOf(program, use)
      const parent = program.parent(use)!
      if (parent.object === use && methodOf(parent) === 'destination' && !withDestination)
        return 'the output is not in it'
      if (!top) continue
      if (top.name === own || taken.has(top.name) || contexts.has(top.name)) continue
      if (isNode(top.name)) return `${top.name} is not in it`
      const more = helperStatements(program, top.name, isNode)
      if (!more) return `${top.name} is not a constant`
      helpers.push(...more)
    }
    return helpers
  }

  // a node whose line can't stand alone is left out, and with it what uses it
  for (let changed = true; changed;) {
    changed = false
    for (const [name, { statement }] of taken) {
      const result = needs(statement, name)
      if (typeof result === 'string') {
        taken.delete(name)
        skip(named.get(name)!, result)
        changed = true
      }
    }
  }

  const statements = statementsOf(program, taken, needs)
  if (!taken.size) return { text: '', ids: [], skipped }

  const code = [...statements]
    .toSorted((a, b) => a.start - b.start)
    .map((s) => document.slice(s.start, s.end))
    .join('\n')
  const here: Record<string, NodeCell> = {}
  for (const name of taken.keys()) {
    const cell = cells[named.get(name)!]
    if (cell) here[name] = cell
  }
  const meta = Object.keys(here).length ? { version: 2, cells: here } : undefined
  const text = meta ? applyChanges(`${code}\n`, writeMeta(`${code}\n`, meta)) : `${code}\n`
  return { text, ids: [...taken.keys()].map((n) => named.get(n)!), skipped }
}

/** The names of the AudioContext that a piece of code is made for. */
function contextsOf(program: Program) {
  const declared = audioContext(program)
  const free = new Set<string>()
  const refs = program.body.flatMap((s) => usesIn(program, s))
  for (const use of refs) {
    if (program.variable(use)) continue
    const parent = program.parent(use)!
    const argument =
      parent.type === 'NewExpression' &&
      parent.arguments[0] === use &&
      (parent.callee.name ?? '').endsWith('Node')
    const owner =
      parent.type === 'MemberExpression' &&
      parent.object === use &&
      (['destination', 'currentTime', 'sampleRate'].includes(methodOf(parent) ?? '') ||
        (methodOf(parent) ?? '').startsWith('create'))
    if (argument || owner) free.add(use.name)
  }
  if (declared) free.add(declared.name)
  for (const name of contextVariables(program)) free.add(name)
  return { declared, free }
}

/** The variables of the top level that are made with `new …AudioContext(…)`. */
function contextVariables(program: Program): string[] {
  return [...program.top.values()]
    .filter((variable) => {
      const init = (variable.defs[0]?.node as unknown as AnyNode | undefined)?.init
      const callee = init?.type === 'NewExpression' ? init.callee : undefined
      return (callee?.property ?? callee)?.name?.endsWith('AudioContext')
    })
    .map((variable) => variable.name)
}

/** `new …Node(…)` or `….create…()`: a variable made like that is a node. */
function isNodeMaker(init: AnyNode | undefined) {
  if (init?.type === 'NewExpression') return (init.callee.name ?? '').endsWith('Node')
  return init?.type === 'CallExpression' && (methodOf(init.callee) ?? '').startsWith('create')
}

/** The new names of the variables of a snippet that the document has already. */
function renamesOf(snippet: Program, target: Program, own: string | undefined) {
  const used = new Set([...target.names, ...snippet.names])
  const renamed = new Map<string, string>()
  for (const name of snippet.top.keys()) {
    if (name === own || !target.names.has(name)) continue
    const base = name.replace(/\d+$/, '')
    let next = name
    for (let i = 2; used.has(next); i++) next = `${base}${i}`
    used.add(next)
    renamed.set(name, next)
  }
  return renamed
}

/** Cells by the layout they came with, and else in a row. */
function layoutOf(
  names: string[],
  renamed: Map<string, string>,
  given: [string, Cell][],
): Record<string, Cell> {
  const at: Record<string, Cell> = {}
  for (const [i, name] of names.entries()) at[renamed.get(name) ?? name] = [i, 0]
  if (!given.length) return at
  const q = Math.min(...given.map(([, c]) => c[0]))
  const r = Math.min(...given.map(([, c]) => c[1]))
  for (const [name, cell] of given) at[renamed.get(name) ?? name] = [cell[0] - q, cell[1] - r]
  return at
}

/** The changes that give the uses of the variables of a snippet their new names. */
function renameChanges(snippet: Program, renamed: Map<string, string>, gone?: AnyNode): Change[] {
  const changes: Change[] = []
  const places = snippet.body.flatMap((s) => usesIn(snippet, s))
  // declarations are uses too, except for the one of the context: it is gone
  for (const use of unique(places)) {
    const name = use.name as string
    const to = renamed.get(name)
    const variable = snippet.variable(use)
    const ours = variable ? snippet.top.get(name) === variable : true
    if (to === undefined || !ours) continue
    if (gone && use.start >= gone.start && use.end <= gone.end) continue
    const parent = snippet.parent(use)
    changes.push({
      from: use.start,
      to: use.end,
      // `{ gain }` is `{ gain: gain }`
      insert: parent?.type === 'Property' && parent.shorthand ? `${name}: ${to}` : to,
    })
  }
  return changes
}

/** Code to add to a document, with its variables renamed where the document has them. */
export function pasteSnippet(document: string, text: string): Pasted {
  if (text.length > MAX_TEXT) refuse('the text is too long to be a snippet')
  const { meta } = readMeta(text)
  const code = stripMeta(text)
  let snippet: Program
  try {
    snippet = parseProgram(code)
  } catch {
    return refuse('the text is not code')
  }
  const makes = snippet.body.some(
    (s) =>
      s.type === 'VariableDeclaration' ||
      (s.type === 'ExpressionStatement' && s.expression.type === 'CallExpression'),
  )
  if (!makes) refuse('the text is not code that makes nodes')
  const target = parseProgram(document)
  const context = audioContext(target)
  if (!context) refuse('there is no `const … = new AudioContext()` at the top level')

  const { declared, free } = contextsOf(snippet)
  if (free.size > 1) refuse('the code uses more than one AudioContext')
  const [theirs] = free

  const renamed = renamesOf(snippet, target, declared?.name)
  if (theirs !== undefined && theirs !== context!.name) renamed.set(theirs, context!.name)

  const changes: Change[] = []
  // its own context goes: the document has one
  const ownStatement = declared && snippet.parent(declared.defs[0]!.node as unknown as AnyNode)
  if (ownStatement) {
    if (ownStatement.declarations.length > 1) refuse('the AudioContext is declared with others')
    changes.push(remove(code, ownStatement))
  }
  changes.push(...renameChanges(snippet, renamed, ownStatement))
  const body = applyChanges(code, changes).trim()
  if (!body) refuse('there is nothing to add but an AudioContext')

  const names: string[] = []
  for (const [name, variable] of snippet.top) {
    const declarator = variable.defs[0]?.node as unknown as AnyNode | undefined
    if (declarator?.type === 'VariableDeclarator' && isNodeMaker(declarator.init)) names.push(name)
  }
  // a pasted block takes the floor that it is pasted on: the cells are for the plane
  const given = Object.entries(meta?.cells ?? {})
    .filter(([name]) => names.includes(name))
    .map(([name, [q, r]]): [string, Cell] => [name, [q, r]])
  const at = layoutOf(names, renamed, given)
  return {
    changes: [append(document, target, body)],
    ids: names.map((n) => renamed.get(n) ?? n),
    cells: at,
  }
}
