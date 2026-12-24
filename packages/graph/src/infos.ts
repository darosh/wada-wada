// Info nodes: a `console.info` call with `/** @info <id> */` right before it says its text on
// the node `info:<id>`. See docs/superpowers/specs/2026-12-24-info-node-design.md.
import { parse, type Comment } from 'acorn'
import { splitFiles } from './files.ts'
import { stripMeta } from './meta.ts'
import { children, type AnyNode } from './program.ts'

export interface InfoCall {
  id: string
  /** The line of the call. */
  line: number
  /** Start of the comment, where the call starts, and where the call ends. */
  start: number
  from: number
  end: number
  /** Just after the `(` of the call, and where its `)` is. */
  open: number
  close: number
}

/** A tag without an id is the id `info`. */
const DEFAULT_ID = 'info'
const TAG = /^\*\s*@info(?:\s+([A-Za-z0-9_-]+))?\s*$/

const isConsoleInfo = ({ expression }: AnyNode) =>
  expression.type === 'CallExpression' &&
  !expression.optional &&
  expression.callee.type === 'MemberExpression' &&
  !expression.callee.computed &&
  expression.callee.object.type === 'Identifier' &&
  expression.callee.object.name === 'console' &&
  expression.callee.property.name === 'info'

/** Every statement of an expression, wherever it is. */
function statements(node: AnyNode, found: AnyNode[] = []) {
  if (node.type === 'ExpressionStatement') found.push(node)
  for (const child of children(node)) statements(child, found)
  return found
}

/**
 * The tagged `console.info` calls of the code of one file, in the order of the code.
 * `offset` is added to the positions and `lineOffset` to the lines.
 */
export function infosIn(source: string, offset = 0, lineOffset = 0): InfoCall[] {
  // most documents have none, and are not parsed for it
  if (!/\/\*\*\s*@info\b/.test(source)) return []
  const comments: Comment[] = []
  const ast = parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    locations: true,
    onComment: comments,
  }) as unknown as AnyNode
  const all = statements(ast).toSorted((a, b) => a.start - b.start)
  return comments.flatMap((comment): InfoCall[] => {
    const tag = comment.type === 'Block' ? TAG.exec(comment.value) : null
    if (!tag) return []
    const id = tag[1] ?? DEFAULT_ID
    const statement = all.find((s) => s.start >= comment.end)
    if (!statement || source.slice(comment.end, statement.start).trim()) return []
    if (!isConsoleInfo(statement)) return []
    const call = statement.expression as AnyNode
    const close = call.end - 1
    const open = source.indexOf('(', call.callee.end) + 1
    return [
      {
        id,
        line: statement.loc!.start.line + lineOffset,
        start: comment.start + offset,
        from: statement.start + offset,
        end: call.end + offset,
        open: open + offset,
        close: close + offset,
      },
    ]
  })
}

/** The tagged calls of a document, which is the `index.js` section of it. */
export function infosOf(document: string): InfoCall[] {
  const section = splitFiles(stripMeta(document)).find((s) => s.file === 'index.js')
  try {
    return section ? infosIn(section.source, section.offset, section.lineOffset) : []
  } catch {
    return [] // code that can't be parsed has no graph either
  }
}
