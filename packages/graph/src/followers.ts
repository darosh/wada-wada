// What follows a transport: a Jig made by `loadJig(ctx, url, { transport })` and a sequence made by `play(source, voices, { transport })`,
// both written as a statement of the top level. The cable from a transport to each is that option of the call.
import { libraryOf } from '@wada-wada/runtime/specifiers'
import type { AnyNode, Program } from './program.ts'
import { transportId } from './transports.ts'

export interface FollowSite {
  /** The id of the node: a sequence is `clip:name`, and a Jig is its variable. */
  node: string
  /** The call that makes it. */
  call: AnyNode
  /** The options, the third argument, when it is there. */
  options?: AnyNode
  /** `transport: name` of the options, when they have it. */
  property?: AnyNode
  /** The id of the transport that it names, when it does. */
  transport?: string
}

/** The names that a library's function is imported as, and the names of its namespace. */
function importsOf(program: Program, library: string, name: string) {
  const named = new Set<string>()
  const spaces = new Set<string>()
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration' || libraryOf(statement.source.value) !== library)
      continue
    for (const specifier of statement.specifiers as AnyNode[]) {
      if (specifier.type === 'ImportNamespaceSpecifier') spaces.add(specifier.local.name)
      else if (specifier.imported?.name === name) named.add(specifier.local.name)
    }
  }
  return { named, spaces }
}

const calls = (call: AnyNode, { named, spaces }: ReturnType<typeof importsOf>, name: string) => {
  const { callee } = call
  if (callee.type === 'Identifier') return named.has(callee.name)
  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    spaces.has(callee.object.name) &&
    callee.property.name === name
  )
}

const keyOf = (property: AnyNode): string | undefined =>
  property.type !== 'Property' || property.computed
    ? undefined
    : (property.key.name ?? property.key.value)

/** The call of a statement, and the variable it is kept in: `play(…)`, `const x = play(…)` and `const x = await loadJig(…)`. */
function callOf(statement: AnyNode): { call?: AnyNode; variable?: string } {
  let call: AnyNode | undefined
  let variable: string | undefined
  if (statement.type === 'ExpressionStatement') call = statement.expression
  else if (statement.type === 'VariableDeclaration' && statement.declarations.length === 1) {
    const [{ id, init }] = statement.declarations
    call = init ?? undefined
    variable = id.type === 'Identifier' ? id.name : undefined
  }
  if (call?.type === 'AwaitExpression') call = call.argument
  return call?.type === 'CallExpression' ? { call, variable } : {}
}

/** What a call of the options says of the transport: the property, and the id of the transport that it names. */
function transportOf(options: AnyNode | undefined) {
  const property =
    options?.type === 'ObjectExpression'
      ? (options.properties as AnyNode[]).find((p) => keyOf(p) === 'transport')
      : undefined
  const name = property?.value?.type === 'Identifier' ? (property.value.name as string) : undefined
  return { property, transport: name ? transportId(name) : undefined }
}

/** Who follows what, in the order of the code: the sequences and the Jigs of the top level that are made by a variable or a play. */
export function followSites(program: Program): FollowSite[] {
  const play = importsOf(program, 'runtime', 'play')
  const load = importsOf(program, 'plugins', 'loadJig')
  const found: FollowSite[] = []
  let unnamed = 0
  for (const statement of program.body) {
    const { call, variable } = callOf(statement)
    if (!call) continue
    let node: string | undefined
    if (calls(call, play, 'play')) node = variable ? `clip:${variable}` : `clip:#${++unnamed}`
    else if (variable && calls(call, load, 'loadJig')) node = variable
    if (!node) continue
    const options = (call.arguments as AnyNode[])[2]
    const { property, transport } = transportOf(options)
    found.push({
      node,
      call,
      ...(options ? { options } : {}),
      ...(property ? { property } : {}),
      ...(transport ? { transport } : {}),
    })
  }
  return found
}

export interface StartSite {
  /** The transport that starts, and the one that it starts with. */
  to: string
  from: string
  /** The statement `to.startWith(from, …)`. */
  statement: AnyNode
}

/** `b.startWith(a, …)` as a statement of the top level: `b` starts with `a`. */
export function startSites(program: Program): StartSite[] {
  const found: StartSite[] = []
  for (const statement of program.body) {
    if (statement.type !== 'ExpressionStatement') continue
    const call: AnyNode = statement.expression
    if (call.type !== 'CallExpression') continue
    const { callee, arguments: args } = call
    if (
      callee.type !== 'MemberExpression' ||
      callee.computed ||
      callee.property.name !== 'startWith' ||
      callee.object.type !== 'Identifier' ||
      args[0]?.type !== 'Identifier'
    )
      continue
    found.push({ to: transportId(callee.object.name), from: transportId(args[0].name), statement })
  }
  return found
}
