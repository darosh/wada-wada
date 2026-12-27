// Transports of the code: a `const` of the top level that is made by `createTransport(…)`, under a JSDoc comment with `@transport`.
// The node shows its state while the code runs, and plays and stops it. Its tempo is the number that the code says: the node does
// not write it.
import { parse, type Comment } from 'acorn'
import { splitFiles } from './files.ts'
import { stripMeta } from './meta.ts'
import type { AnyNode } from './program.ts'

export interface TransportSite {
  /** The name of the variable. */
  name: string
  /** Of the options, when they are a plain number. */
  bpm?: number
  /** `[beatsPerBar, beatUnit]` of the options, when they are plain numbers. */
  signature?: [number, number]
  /** Start of its comment, and end of the statement that declares it. */
  start: number
  end: number
  line: number
}

export const transportId = (name: string) => `transport:${name}`

const number = (node: AnyNode | undefined): number | undefined =>
  node?.type === 'Literal' && typeof node.value === 'number' ? node.value : undefined

/** What the options of `createTransport` say that is a plain number. */
function optionsOf(call: AnyNode): Pick<TransportSite, 'bpm' | 'signature'> {
  // `createTransport(ctx, options)`
  const options = call.arguments?.[1] as AnyNode | undefined
  if (options?.type !== 'ObjectExpression') return {}
  let bpm: number | undefined
  let signature: [number, number] | undefined
  for (const property of options.properties as AnyNode[]) {
    if (property.type !== 'Property' || property.computed || property.key.type !== 'Identifier')
      continue
    if (property.key.name === 'bpm') bpm = number(property.value)
    if (property.key.name === 'signature' && property.value.type === 'ArrayExpression') {
      const [a, b] = (property.value.elements as (AnyNode | null)[]).map((e) =>
        number(e ?? undefined),
      )
      if (a !== undefined && b !== undefined) signature = [a, b]
    }
  }
  return { bpm, signature }
}

/** The call of `createTransport(…)` that a statement is the declaration of, with the variable that holds it. */
function declared(statement: AnyNode): { name: string; call: AnyNode } | undefined {
  if (statement.type !== 'VariableDeclaration' || statement.declarations.length !== 1) return
  const [{ id, init }] = statement.declarations
  if (id.type !== 'Identifier' || init?.type !== 'CallExpression') return
  return init.callee.type === 'Identifier' && init.callee.name === 'createTransport'
    ? { name: id.name, call: init }
    : undefined
}

/** The transports of one file: `const t = createTransport(…)` of its top level under a comment with `@transport`. */
export function transportsIn(source: string, offset = 0, lineOffset = 0): TransportSite[] {
  if (!source.includes('@transport')) return []
  const comments: Comment[] = []
  const ast = parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    locations: true,
    onComment: comments,
  }) as unknown as AnyNode
  const found: TransportSite[] = []
  for (const comment of comments) {
    if (comment.type !== 'Block' || !comment.value.startsWith('*')) continue
    if (!/^[\s*]*@transport\b/m.test(comment.value)) continue
    const statement = (ast.body as AnyNode[]).find((s) => s.start >= comment.end)
    if (!statement || source.slice(comment.end, statement.start).trim()) continue
    const made = declared(statement)
    if (!made) continue
    found.push({
      name: made.name,
      ...optionsOf(made.call),
      start: comment.start + offset,
      end: statement.end + offset,
      line: statement.loc!.start.line + lineOffset,
    })
  }
  return found
}

/** The transports of a document, which is the `index.js` section of it. */
export function transportsOf(document: string): TransportSite[] {
  const section = splitFiles(stripMeta(document)).find((s) => s.file === 'index.js')
  try {
    return section ? transportsIn(section.source, section.offset, section.lineOffset) : []
  } catch {
    return []
  }
}
