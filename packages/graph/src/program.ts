// The parsed index.js of a document, with positions that count from the start of
// the whole file, and its variables resolved.
import { parse, type Node } from 'acorn'
import { analyze, type Variable } from 'eslint-scope'
import { splitFiles } from './files.ts'
import { stripMeta } from './meta.ts'

// acorn's node union is awkward to walk generically
export type AnyNode = Node & Record<string, any>

export const children = (node: AnyNode): AnyNode[] =>
  Object.values(node)
    .flat()
    .filter((c): c is AnyNode => !!c && typeof (c as AnyNode).type === 'string')

/** The number a node stands for: `5` or `-5`. */
export const numberOf = (node: AnyNode | undefined): number | undefined => {
  if (node?.type === 'Literal') return typeof node.value === 'number' ? node.value : undefined
  if (node?.type !== 'UnaryExpression' || node.operator !== '-') return
  const value = node.argument.type === 'Literal' ? node.argument.value : undefined
  return typeof value === 'number' ? -value : undefined
}

export interface Program {
  /** Statements of the top level. */
  body: AnyNode[]
  /** End of the code of index.js, without trailing space. */
  end: number
  parent(node: AnyNode): AnyNode | undefined
  /** The expression or statement at exactly this range, the outermost one. */
  at(start: number, end: number): AnyNode | undefined
  /** What an identifier refers to, unless it is a global. */
  variable(identifier: AnyNode): Variable | undefined
  /** Variables of the top level, by name. */
  top: Map<string, Variable>
  /** Every variable and global in use, so new names can avoid them. */
  names: Set<string>
}

let last: { document: string; program: Program } | undefined

/** Throws a SyntaxError when index.js can't be parsed. */
export function parseProgram(document: string): Program {
  if (last?.document === document) return last.program
  const sections = splitFiles(stripMeta(document))
  const section = sections.find((s) => s.file === 'index.js')
  if (!section) throw new Error('the document has no index.js')
  // blanks in place of what comes before, so positions are those of the document
  const source = document.slice(0, section.offset).replace(/[^\n]/g, ' ') + section.source
  const ast = parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    ranges: true,
  }) as unknown as AnyNode

  const parents = new Map<AnyNode, AnyNode>()
  const ranges = new Map<string, AnyNode>()
  const walk = (node: AnyNode) => {
    const range = `${node.start}:${node.end}`
    if (node.type !== 'ExpressionStatement' && !ranges.has(range)) ranges.set(range, node)
    for (const child of children(node)) {
      parents.set(child, node)
      walk(child)
    }
  }
  walk(ast)

  const manager = analyze(ast as any, { ecmaVersion: 2026, sourceType: 'module' })
  const resolved = new Map<unknown, Variable>()
  const top = new Map<string, Variable>()
  const names = new Set<string>()
  for (const scope of manager.scopes) {
    for (const reference of scope.through) names.add(reference.identifier.name)
    for (const variable of scope.variables) {
      names.add(variable.name)
      for (const identifier of variable.identifiers) resolved.set(identifier, variable)
      for (const reference of variable.references) resolved.set(reference.identifier, variable)
      if (scope.type === 'module') top.set(variable.name, variable)
    }
  }

  const program: Program = {
    body: ast.body,
    end: section.offset + section.source.trimEnd().length,
    parent: (node) => parents.get(node),
    at: (start, end) => ranges.get(`${start}:${end}`),
    variable: (identifier) => resolved.get(identifier),
    top,
    names,
  }
  last = { document, program }
  return program
}

/** What is wrong with index.js, as the parser says it with the position, or nothing when it parses. */
export function syntaxError(document: string): string | undefined {
  try {
    parseProgram(document)
    return undefined
  } catch (error) {
    if (error instanceof SyntaxError) return error.message
    throw error
  }
}
