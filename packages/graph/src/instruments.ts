// Functions that play notes, declared by a JSDoc comment. See doc/concept/instruments.md.
import { inferred, roles, type Role } from '@wada-wada/runtime/roles'
import { parse, type Comment } from 'acorn'
import { splitFiles } from './files.ts'
import { stripMeta } from './meta.ts'
import type { AnyNode } from './program.ts'

export { roles, type Role }

export interface InstrumentParam {
  name: string
  /** Without one it is a plain argument, left out when playing so its default applies. */
  role?: Role
  optional: boolean
}

export interface Instrument {
  /** The name of the function, a variable of the top level of index.js. */
  name: string
  /** What the comment says before its first tag. */
  description: string
  params: InstrumentParam[]
  /**
   * It returns a voice with `release(time)`, so a note lasts until it is let go. Without
   * it a note is a one-shot and ends by itself.
   */
  gate: boolean
  /** The note it takes, if any. */
  pitch?: 'midi' | 'hz'
  line: number
  /** Start of its comment, and end of the statement that declares it. */
  start: number
  end: number
}

/** Text of a JSDoc comment without the stars at the start of its lines. */
const clean = (comment: string) =>
  comment
    .split('\n')
    .map((line) => line.replace(/^\s*\*? ?/, ''))
    .join('\n')

/** The part of `text` after a `{type}` that may hold braces of its own. */
function afterType(text: string) {
  if (!text.startsWith('{')) return text
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}' && --depth === 0) return text.slice(i + 1)
  }
  return ''
}

/** `@param` tags by parameter name, with the role their text names. */
function tagged(text: string) {
  const found = new Map<string, { role?: Role; optional: boolean }>()
  for (const block of text.split(/^(?=@)/m)) {
    if (!block.startsWith('@param')) continue
    const rest = afterType(block.slice('@param'.length).trim())
    const name = /^(\[?)\s*([\w$]+)/.exec(rest.trim())
    if (!name) continue
    const role = new RegExp(`@(${roles.join('|')})\\b`).exec(rest)?.[1] as Role | undefined
    found.set(name[2]!, { role, optional: !!name[1] })
  }
  return found
}

const functionOf = (statement: AnyNode): { name: string; fn: AnyNode } | undefined => {
  const declaration =
    statement.type === 'ExportNamedDeclaration' && statement.declaration
      ? statement.declaration
      : statement
  if (declaration.type === 'FunctionDeclaration' && declaration.id)
    return { name: declaration.id.name, fn: declaration }
  if (declaration.type !== 'VariableDeclaration') return
  const [first] = declaration.declarations
  if (
    first?.id.type === 'Identifier' &&
    ['ArrowFunctionExpression', 'FunctionExpression'].includes(first.init?.type)
  )
    return { name: first.id.name, fn: first.init }
}

/**
 * The instruments of the code of one file: functions of its top level that have a
 * JSDoc comment with `@instrument`. `offset` is added to the positions.
 */
export function instrumentsIn(source: string, offset = 0, lineOffset = 0): Instrument[] {
  if (!source.includes('@instrument')) return []
  const comments: Comment[] = []
  const ast = parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    locations: true,
    onComment: comments,
  }) as unknown as AnyNode
  const found: Instrument[] = []
  for (const comment of comments) {
    if (comment.type !== 'Block' || !comment.value.startsWith('*')) continue
    const text = clean(comment.value.slice(1))
    if (!/^@instrument\b/m.test(text)) continue
    const statement = (ast.body as AnyNode[]).find((s) => s.start >= comment.end)
    if (!statement || source.slice(comment.end, statement.start).trim()) continue
    const target = functionOf(statement)
    if (!target) continue
    const tags = tagged(text)
    const params = (target.fn.params as AnyNode[]).map((p): InstrumentParam => {
      const id = p.type === 'AssignmentPattern' ? p.left : p
      const name: string = id.type === 'Identifier' ? id.name : ''
      const tag = tags.get(name)
      return {
        name,
        role: tag ? tag.role : inferred[name],
        optional: !!tag?.optional || p.type === 'AssignmentPattern',
      }
    })
    found.push({
      name: target.name,
      description: text.split(/^@/m)[0]!.replace(/\s+/g, ' ').trim(),
      params,
      gate: /^@returns?\b/m.test(text),
      pitch: params.find((p) => p.role === 'midi' || p.role === 'hz')?.role as Instrument['pitch'],
      line: statement.loc!.start.line + lineOffset,
      start: comment.start + offset,
      end: statement.end + offset,
    })
  }
  return found
}

/** The instruments of a document, which is the `index.js` section of it. */
export function instrumentsOf(document: string): Instrument[] {
  const section = splitFiles(stripMeta(document)).find((s) => s.file === 'index.js')
  try {
    return section ? instrumentsIn(section.source, section.offset, section.lineOffset) : []
  } catch {
    return [] // code that can't be parsed has no graph either
  }
}
