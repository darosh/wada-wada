// Sliders: the variables that `@slider` makes one, and what an edit of the value of one
// means. See FILE_FORMAT.md.
import { parse, type Comment } from 'acorn'
import type { Edit } from './edit.ts'
import { splitFiles } from './files.ts'
import { sliderRange, stripMeta } from './meta.ts'
import type { Graph } from './model.ts'
import { numberOf, parseProgram, type AnyNode, type Program } from './program.ts'

type SetParam = Extract<Edit, { type: 'setParam' }>

/** A `const` of the top level with `@slider min max [step]` right above it. */
export interface VariableSlider {
  name: string
  min: number
  max: number
  step: number
  value: number
  /** Where its number is. */
  start: number
  end: number
  statement: { start: number; end: number }
}

/** The range that a comment says, and nothing for one that is none. */
function rangeOf(comment: string) {
  const found = /@slider[ \t]+(\S+)[ \t]+(\S+)(?:[ \t]+([^\s*]+))?/.exec(comment)
  if (!found) return
  const [min, max, step] = [found[1], found[2], found[3]].map((t) =>
    t === undefined ? undefined : Number(t),
  )
  if (!Number.isFinite(min) || !Number.isFinite(max) || !(min! < max!)) return
  if (step !== undefined && !(step > 0)) return
  return sliderRange({ min, max, step })
}

/** The Variable sliders of the code of one file. `offset` is added to the positions. */
export function variableSlidersIn(source: string, offset = 0): VariableSlider[] {
  if (!source.includes('@slider')) return []
  const comments: Comment[] = []
  const ast = parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    onComment: comments,
  }) as unknown as AnyNode
  return comments.flatMap((comment): VariableSlider[] => {
    if (comment.type !== 'Block' || !comment.value.startsWith('*')) return []
    const range = rangeOf(comment.value)
    const statement = (ast.body as AnyNode[]).find((s) => s.start >= comment.end)
    // right above: no blank line between
    if (
      !range ||
      !statement ||
      !/^[ \t]*\r?\n?[ \t]*$/.test(source.slice(comment.end, statement.start))
    )
      return []
    if (statement.type !== 'VariableDeclaration' || statement.kind !== 'const') return []
    if (statement.declarations.length !== 1) return []
    const [{ id, init }] = statement.declarations as AnyNode[] as [AnyNode]
    const value = numberOf(init)
    if (id.type !== 'Identifier' || value === undefined) return []
    return [
      {
        name: id.name,
        ...range,
        value,
        start: init.start + offset,
        end: init.end + offset,
        statement: { start: statement.start + offset, end: statement.end + offset },
      },
    ]
  })
}

/** The Variable sliders of a document. Code that can't be parsed has none. */
export function variableSlidersOf(document: string): VariableSlider[] {
  const section = splitFiles(stripMeta(document)).find((s) => s.file === 'index.js')
  try {
    return section ? variableSlidersIn(section.source, section.offset) : []
  } catch {
    return []
  }
}

/** Methods of arrays that call what they are given at once. */
const AT_ONCE = new Set(['map', 'forEach', 'reduce', 'filter', 'flatMap', 'from'])

/** Whether a function is called only after the code has run, as far as its text tells. */
function runsLater(program: Program, fn: AnyNode) {
  const parent = program.parent(fn)
  if (parent?.type !== 'CallExpression') return true
  if (parent.callee === fn) return false
  return !AT_ONCE.has(parent.callee.property?.name)
}

/** Whether an identifier is all of what a param is given: an option of a node, or `.value =`. */
function givesParam(program: Program, node: AnyNode) {
  const parent = program.parent(node)
  if (parent?.type === 'AssignmentExpression')
    return parent.right === node && parent.left.property?.name === 'value'
  if (parent?.type !== 'Property' || parent.value !== node) return false
  const options = program.parent(parent)!
  return program.parent(options)?.type === 'NewExpression'
}

/**
 * How the code reads a variable where it runs only once: the reads that give a param its
 * value, and whether there is another, so that a new value is not seen without a new run.
 */
export function sliderReads(document: string, name: string) {
  const program = parseProgram(document)
  let params = 0
  let once = false
  for (const reference of program.top.get(name)?.references ?? []) {
    const node = reference.identifier as unknown as AnyNode
    // the declaration itself
    if (program.parent(node)?.type === 'VariableDeclarator' && program.parent(node)!.id === node)
      continue
    let later = false
    for (let at = program.parent(node); at; at = program.parent(at))
      if (at.type.includes('Function') && runsLater(program, at)) later = true
    // what runs later reads the value that the variable has then
    if (later) continue
    if (givesParam(program, node)) params++
    else once = true
  }
  return { params, once }
}

export const sliderUse = (document: string, name: string): 'live' | 'once' =>
  sliderReads(document, name).once ? 'once' : 'live'

/**
 * The value of a connected Parameter slider is that of its target: the edit of it. Any
 * other edit is as it is.
 */
export function sliderEdit(graph: Graph, edit: SetParam): SetParam {
  const event = graph.nodes.find((n) => n.id === edit.node)?.event
  if (event?.kind !== 'slider' || edit.param !== 'value') return edit
  const { to, param } = event
  return to && param ? { type: 'setParam', node: to, param, value: edit.value } : edit
}
