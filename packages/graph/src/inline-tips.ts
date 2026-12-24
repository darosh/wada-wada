// Inline tips: a `/** @tip text */` comment in the code is a tip node, `tip:@1`, `tip:@2`…
// in the order of the code. It is about the first node of the statement right below it.
import { parse, type Comment } from 'acorn'
import { splitFiles } from './files.ts'
import { stripMeta } from './meta.ts'
import { children, type AnyNode } from './program.ts'

export interface InlineTip {
  /** The name in the id: `@1` for the first. */
  name: string
  text: string
  /** The comment, from its opening to its closing characters. */
  start: number
  end: number
  /** The text as it is written in the comment, which is what is selected to change it. */
  textStart: number
  textEnd: number
  /** The statement below the comment, where the tip is about its first node. */
  below?: { start: number; end: number }
  /** When the statement below is a class: the tip is about its instances. */
  className?: string
}

/** Whether the name of a tip is of an inline one. */
export const isInlineName = (name: string) => name.startsWith('@')

const TAG = /^\*\s*@tip\b[ \t]*/

/** Every statement, wherever it is, outermost first among those that start together. */
function statements(node: AnyNode, found: AnyNode[] = []) {
  if (/Statement$|Declaration$/.test(node.type) && node.type !== 'ClassBody') found.push(node)
  for (const child of children(node)) statements(child, found)
  return found
}

/** The text of a comment: its lines without the leading `*` of a block comment. */
const unwrapped = (text: string) =>
  text
    .split('\n')
    .map((line) => line.replace(/^\s*\*?\s?/, '').trimEnd())
    .join('\n')
    .trim()

/** The inline tips of the code of one file. `offset` is added to the positions. */
export function inlineTipsIn(source: string, offset = 0): InlineTip[] {
  // most documents have none, and are not parsed for it
  if (!/\/\*\*\s*@tip\b/.test(source)) return []
  const comments: Comment[] = []
  const ast = parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    onComment: comments,
  }) as unknown as AnyNode
  const all = statements(ast).toSorted((a, b) => a.start - b.start || b.end - a.end)
  const found: InlineTip[] = []
  for (const comment of comments) {
    const tag = comment.type === 'Block' ? TAG.exec(comment.value) : null
    if (!tag) continue
    const statement = all.find((s) => s.start >= comment.end)
    const declared = statement?.declaration ?? statement
    const className = declared?.type === 'ClassDeclaration' ? declared.id?.name : undefined
    // `/*` is two characters before the value
    const textStart = comment.start + 2 + tag[0].length
    const textEnd = Math.max(textStart, comment.start + 2 + comment.value.trimEnd().length)
    found.push({
      name: `@${found.length + 1}`,
      text: unwrapped(comment.value.slice(tag[0].length)),
      start: comment.start + offset,
      end: comment.end + offset,
      textStart: textStart + offset,
      textEnd: textEnd + offset,
      ...(className ? { className } : {}),
      ...(statement
        ? { below: { start: statement.start + offset, end: statement.end + offset } }
        : {}),
    })
  }
  return found
}

/** The inline tips of a document, which are in the `index.js` section of it. */
export function inlineTipsOf(document: string): InlineTip[] {
  const section = splitFiles(stripMeta(document)).find((s) => s.file === 'index.js')
  try {
    return section ? inlineTipsIn(section.source, section.offset) : []
  } catch {
    return [] // code that can't be parsed has no graph either
  }
}
