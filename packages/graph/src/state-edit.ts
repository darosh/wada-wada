// Writes the state of a Web Audio Module in the code that makes it: the third argument of
// `createInstance(group, context, state)`, which a module starts from.
import type { Change } from './changes.ts'
import type { Graph } from './model.ts'
import { isModule } from './params.ts'
import { parseProgram, type AnyNode } from './program.ts'

const flat = (value: unknown) =>
  value === null ||
  typeof value !== 'object' ||
  Object.values(value).every((v) => typeof v !== 'object' || v === null)

/**
 * The state as the code writes it, an object indented as the statement that it is in. What holds
 * only plain values, such as one parameter, takes a line, so that many of them are not a page.
 */
function literalOf(state: unknown, indent: string) {
  const write = (value: unknown, depth: number): string => {
    if (value === null || typeof value !== 'object') return JSON.stringify(value)
    const entries = Array.isArray(value)
      ? value.map((v) => ['', v] as const)
      : Object.entries(value).filter(([, v]) => v !== undefined)
    if (!entries.length) return Array.isArray(value) ? '[]' : '{}'
    const item = ([key, v]: readonly [string, unknown]) =>
      `${Array.isArray(value) ? '' : `${JSON.stringify(key)}: `}${write(v, depth + 1)}`
    const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}']
    if (flat(value)) return `${open} ${entries.map(item).join(', ')} ${close}`
    const pad = '  '.repeat(depth + 1)
    return `${open}\n${entries.map((e) => pad + item(e)).join(',\n')}\n${'  '.repeat(depth)}${close}`
  }
  if (state === undefined) throw new Error('the module has no state to write')
  return write(state, 0).replaceAll('\n', `\n${indent}`)
}

/** What a module takes its state from: `await wam.audioNode.setState(state)` after it is made. */
const isStateCall = (statement: AnyNode, name: string) => {
  let call: AnyNode | undefined = statement.expression
  if (statement.type !== 'ExpressionStatement') return undefined
  if (call?.type === 'AwaitExpression') call = call.argument as AnyNode
  const callee = call?.type === 'CallExpression' ? (call.callee as AnyNode) : undefined
  const holder = callee?.type === 'MemberExpression' ? (callee.object as AnyNode) : undefined
  return callee?.property?.name === 'setState' &&
    holder?.type === 'MemberExpression' &&
    holder.object?.name === name &&
    holder.property?.name === 'audioNode'
    ? call
    : undefined
}

/**
 * The state of a Jig, as the third argument of `loadJig(context, url, { state })`: a plugin is given its state as it starts, and
 * not after (messaging.md 1.2). A `state` that is there is replaced, and an options object that is there gets one.
 */
function jigState(call: AnyNode, state: unknown, indent: string): Change[] {
  const text = literalOf(state, indent)
  const options = call.arguments?.[2] as AnyNode | undefined
  if (!options) {
    const last = call.arguments?.[1] as AnyNode | undefined
    if (!last) throw new Error('the Jig is made without the address of the plugin')
    return [{ from: last.end, to: last.end, insert: `, { state: ${text} }` }]
  }
  if (options.type !== 'ObjectExpression')
    throw new Error('the options of loadJig are not an object')
  const there = (options.properties as AnyNode[]).find(
    (p) =>
      p.type === 'Property' && !p.computed && (p.key.name === 'state' || p.key.value === 'state'),
  )
  if (there) return [{ from: there.value.start, to: there.value.end, insert: text }]
  const properties = options.properties as AnyNode[]
  if (properties.length) {
    const end = properties[properties.length - 1]!.end
    return [{ from: end, to: end, insert: `, state: ${text}` }]
  }
  return [{ from: options.start, to: options.end, insert: `{ state: ${text} }` }]
}

/**
 * Writes the state in the code after the statement that makes the module, `const wam = await
 * Module.createInstance(group, context)`, as `await wam.audioNode.setState(state)`; a statement
 * of that kind that is there is given the new state instead. It is not the third argument of
 * createInstance: the SDK does not hand it to the module, which a module has to do itself.
 */
/** Whether the module is the value of a `const name = …` at the top level: the only place that its state can be written beside. */
const isConstOfModule = (
  declarator: AnyNode | undefined,
  statement: AnyNode | undefined,
  body: AnyNode[],
) =>
  declarator?.type === 'VariableDeclarator' &&
  declarator.id.type === 'Identifier' &&
  !!statement &&
  body.includes(statement)

export function setState(document: string, graph: Graph, node: string, state: unknown): Change[] {
  const found = graph.nodes.find((n) => n.id === node)
  const source = found?.source
  if (!isModule(found) || !source) throw new Error('not a module that the code makes')
  const program = parseProgram(document)
  let at: AnyNode | undefined = program.at(source.start, source.end)
  const jig = at?.type === 'CallExpression' && at.callee?.name === 'loadJig' ? at : undefined
  while (at && program.parent(at)?.type === 'AwaitExpression') at = program.parent(at)
  const declarator = at && program.parent(at)
  const statement = declarator && program.parent(declarator)
  if (!isConstOfModule(declarator, statement, program.body))
    throw new Error('the module is not made as `const name = await Module.createInstance(…)`')
  const name = declarator!.id.name as string
  const lineStart = document.lastIndexOf('\n', statement!.start) + 1
  const indent = /^\s*/.exec(document.slice(lineStart))![0]
  if (jig) return jigState(jig, state, indent)
  const text = literalOf(state, indent)
  const there = program.body
    .slice(program.body.indexOf(statement!) + 1)
    .map((s) => isStateCall(s, name))
    .find(Boolean)
  const argument = there?.arguments?.[0] as AnyNode | undefined
  if (argument) return [{ from: argument.start, to: argument.end, insert: text }]
  return [
    {
      from: statement!.end,
      to: statement!.end,
      insert: `\n${indent}await ${name}.audioNode.setState(${text})`,
    },
  ]
}
