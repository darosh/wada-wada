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
 * Writes the state in the code after the statement that makes the module, `const wam = await
 * Module.createInstance(group, context)`, as `await wam.audioNode.setState(state)`; a statement
 * of that kind that is there is given the new state instead. It is not the third argument of
 * createInstance: the SDK does not hand it to the module, which a module has to do itself.
 */
export function setState(document: string, graph: Graph, node: string, state: unknown): Change[] {
  const found = graph.nodes.find((n) => n.id === node)
  const source = found?.source
  if (!isModule(found) || !source) throw new Error('not a module that the code makes')
  const program = parseProgram(document)
  let at: AnyNode | undefined = program.at(source.start, source.end)
  while (at && program.parent(at)?.type === 'AwaitExpression') at = program.parent(at)
  const declarator = at && program.parent(at)
  const statement = declarator && program.parent(declarator)
  if (
    declarator?.type !== 'VariableDeclarator' ||
    declarator.id.type !== 'Identifier' ||
    !statement ||
    !program.body.includes(statement)
  )
    throw new Error('the module is not made as `const name = await Module.createInstance(…)`')
  const name = declarator.id.name as string
  const lineStart = document.lastIndexOf('\n', statement.start) + 1
  const indent = /^\s*/.exec(document.slice(lineStart))![0]
  const text = literalOf(state, indent)
  const there = program.body
    .slice(program.body.indexOf(statement) + 1)
    .map((s) => isStateCall(s, name))
    .find(Boolean)
  const argument = there?.arguments?.[0] as AnyNode | undefined
  if (argument) return [{ from: argument.start, to: argument.end, insert: text }]
  return [
    {
      from: statement.end,
      to: statement.end,
      insert: `\n${indent}await ${name}.audioNode.setState(${text})`,
    },
  ]
}
