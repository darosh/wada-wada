// Where the value of an AudioParam comes from in the source, and what of it can
// be changed from the graph. See doc/concept/graph-model.md.
import type { Graph, GraphNode, ParamUse, Primitive, SourceSite } from './model.ts'
import { children, numberOf, parseProgram, type AnyNode, type Program } from './program.ts'

/** A number, or the value of a property, in the source that may be rewritten. */
export interface Field<T extends Primitive = number> {
  start: number
  end: number
  value: T
  line: number
  /** What it is, such as `value` or `setValueAtTime`. */
  label: string
  /** Name of the constant, when the number is that of a `const`. */
  constant?: string
  /** Lines using the constant. */
  affects?: number[]
  /** The smallest value that keeps the code running, and whether 0 does. */
  min?: number
  nonZero?: boolean
}

export interface ParamEditing {
  /** The number that is the value of the parameter. */
  main?: Field
  /** Numbers that go into it, when there is no single one. */
  inputs: Field[]
  /** No line sets it yet, but one can be added. */
  addable?: boolean
  /** Why there is no `main`. */
  reason?: string
  /** A new value may be applied to what is playing, and that is all there is to it. */
  live: boolean
}

const lineOf = (document: string, position: number) =>
  document.slice(0, position).split('\n').length

/** A number, string or boolean written out. */
const primitiveOf = (node: AnyNode): Primitive | undefined =>
  node.type === 'Literal' && ['string', 'boolean'].includes(typeof node.value)
    ? (node.value as Primitive)
    : numberOf(node)

function field<T extends Primitive = number>(
  document: string,
  program: Program,
  node: AnyNode,
  label: string,
  read = numberOf as (node: AnyNode) => T | undefined,
): Field<T> | undefined {
  const value = read(node)
  if (value !== undefined)
    return { start: node.start, end: node.end, value, line: lineOf(document, node.start), label }
  if (node.type !== 'Identifier') return
  const variable = program.variable(node)
  const definition = variable?.defs[0]
  if (definition?.type !== 'Variable' || (definition.parent as any)?.kind !== 'const') return
  const declarator = definition.node as unknown as AnyNode
  const init = declarator.id.type === 'Identifier' && declarator.init
  if (!init || read(init) === undefined) return
  const uses = variable!.references
    .map((r) => (r.identifier as unknown as AnyNode).start)
    .filter((start) => start !== declarator.id.start)
    .map((start) => lineOf(document, start))
  return {
    start: init.start,
    end: init.end,
    value: read(init)!,
    line: lineOf(document, init.start),
    label,
    constant: node.name,
    affects: [...new Set(uses)],
  }
}

/** The numbers and numeric constants an expression is made of. */
function fieldsIn(document: string, program: Program, node: AnyNode, label: string): Field[] {
  const found = field(document, program, node, label)
  if (found) return [found]
  const parts =
    node.type === 'MemberExpression'
      ? [] // `params[0]` is not an input
      : node.type === 'CallExpression' || node.type === 'NewExpression'
        ? (node.arguments as AnyNode[])
        : node.type === 'Property'
          ? [node.value]
          : node.type.includes('Function')
            ? []
            : children(node)
  return parts.flatMap((part) => fieldsIn(document, program, part, label))
}

const property = (object: AnyNode | undefined, name: string): AnyNode | undefined =>
  object?.type === 'ObjectExpression'
    ? object.properties.find(
        (p: AnyNode) =>
          p.type === 'Property' && !p.computed && (p.key.name ?? p.key.value) === name,
      )?.value
    : undefined

/** `{ gain: 0.7 }` of `new GainNode(ctx, …)`, and `parameterData` of a worklet node. */
function option(creation: AnyNode | undefined, param: string): AnyNode | undefined {
  if (creation?.type !== 'NewExpression') return
  const options =
    creation.callee.name === 'AudioWorkletNode'
      ? property(creation.arguments[2], 'parameterData')
      : creation.arguments[1]
  return property(options, param)
}

/** Nodes made by the same line as this one, itself included. */
const copiesOf = (graph: Graph, node: GraphNode) =>
  graph.nodes.filter((n) => n.type === node.type && n.source?.start === node.source!.start).length

const unique = (fields: Field[]) => [...new Map(fields.map((f) => [f.start, f])).values()]

/** The `const x = <creation of the node>` of the top level, if that is how it is made. */
export function declarationOf(
  program: Program,
  source: SourceSite,
): { statement: AnyNode; name: string } | undefined {
  let creation = program.at(source.start, source.end)
  // `const wam = await Module.createInstance(…)`: what is awaited is where it is made
  while (creation && program.parent(creation)?.type === 'AwaitExpression')
    creation = program.parent(creation)
  const declarator = creation && program.parent(creation)
  if (declarator?.type !== 'VariableDeclarator' || declarator.id.type !== 'Identifier') return
  const statement = program.parent(declarator)!
  if (!program.body.includes(statement)) return
  return { statement, name: declarator.id.name }
}

/** Whether a node is of a Web Audio Module, by what its class extends. */
export const isModule = (node?: GraphNode) =>
  !!node && (!!node.wam || !!node.bases?.includes('WamNode'))

const noParamEdit = (reason: string): ParamEditing => ({ inputs: [], reason, live: false })

/** Times must not be negative, and a ramp can't reach 0 exponentially. */
function automationLimits(method: string, argument: number): Partial<Field> {
  if (!method.endsWith('Time')) return {}
  if (argument > 0) return { min: 0 }
  return method === 'exponentialRampToValueAtTime' ? { nonZero: true } : {}
}

/** What the code does to a param: assignments, the numbers of calls, and whether any is unclear. */
function usesOf(document: string, program: Program, sites: SourceSite[]) {
  const writes: AnyNode[] = []
  const automation: Field[] = []
  let unknown = false
  for (const site of sites) {
    const expression = program.at(site.start, site.end)
    if (expression?.type === 'AssignmentExpression') writes.push(expression)
    else if (expression?.type === 'CallExpression') {
      const method: string = expression.callee.property?.name ?? 'call'
      for (const [i, argument] of (expression.arguments as AnyNode[]).entries()) {
        const limits = automationLimits(method, i)
        for (const found of fieldsIn(document, program, argument, method))
          automation.push({ ...found, ...limits })
      }
    } else unknown = true
  }
  return { writes, automation, unknown }
}

/**
 * Why the code of a param can't be changed. `followable`: its inputs are still worth showing,
 * as the code is understood.
 */
function blockedBy(
  graph: Graph,
  node: GraphNode,
  use: ParamUse | undefined,
  writes: AnyNode[],
  unknown: boolean,
): { reason: string; followable: boolean } | undefined {
  const copies = copiesOf(graph, node)
  if (copies > 1) return { reason: `one of ${copies} nodes made by this line`, followable: true }
  if (Object.keys(use?.calls ?? {}).some((how) => how !== 'value'))
    return { reason: 'driven by automation', followable: true }
  if (unknown || (use && !writes.length))
    return { reason: "set in a way that can't be followed", followable: false }
  if (writes.length > 1) return { reason: 'set in several places', followable: true }
  if (writes[0] && writes[0].operator !== '=') return { reason: 'computed', followable: true }
}

export function paramEditing(
  document: string,
  graph: Graph,
  id: string,
  param: string,
): ParamEditing {
  const node: GraphNode | undefined = graph.nodes.find((n) => n.id === id)
  // a parameter of a module is not in the text: it is set on the node, and only while it plays
  if (isModule(node)) return { inputs: [], live: true }
  if (!node?.source) return noParamEdit('the node has no source')
  if (node.group) return noParamEdit('part of a library object')
  const program = parseProgram(document)
  const use = node.params[param]
  const fromOption = option(program.at(node.source.start, node.source.end), param)
  const { writes, automation, unknown } = usesOf(document, program, use?.sources ?? [])

  const values = [...(fromOption ? [fromOption] : []), ...writes.map((w) => w.right as AnyNode)]
  const inputs = () =>
    unique([...values.flatMap((v) => fieldsIn(document, program, v, 'value')), ...automation])
  const refuse = (reason: string): ParamEditing => ({ inputs: inputs(), reason, live: false })

  const blocked = blockedBy(graph, node, use, writes, unknown)
  if (blocked) return blocked.followable ? refuse(blocked.reason) : noParamEdit(blocked.reason)

  const value = values.at(-1)
  if (!value) {
    if (!declarationOf(program, node.source)) return noParamEdit('not set by the code')
    return { inputs: [], addable: true, live: node.instances.created === 1 }
  }
  const main = field(document, program, value, 'value')
  if (!main) return refuse('computed')
  const shared = (main.affects?.length ?? 0) > 1
  return { main, inputs: [], live: node.instances.created === 1 && !shared }
}

export interface PropEditing {
  /** What is written in the code for it. */
  main?: Field<Primitive>
  /** No line sets it yet, but one can be added. */
  addable?: boolean
  /** Why it can't be changed. */
  reason?: string
  /** A new value may be applied to what is playing. */
  live: boolean
}

/** Properties that only the constructor takes: they can't be tried on what is playing. */
export const constructorProps: readonly string[] = ['numberOfInputs', 'numberOfOutputs']

/** The place of a channel count in `ctx.createChannelSplitter(6)`, which is a number or nothing. */
const positional = (creation: AnyNode | undefined): AnyNode | undefined =>
  creation?.type === 'CallExpression' && /^createChannel(Splitter|Merger)$/.test(method(creation))
    ? creation.arguments[0]
    : undefined

const method = (call: AnyNode): string => call.callee?.property?.name ?? ''

/** `{ type: 'sine' }` of `new OscillatorNode(ctx, …)`; a worklet node has its own before it. */
const optionsOf = (creation: AnyNode | undefined): AnyNode | undefined =>
  creation?.type === 'NewExpression'
    ? creation.arguments[creation.callee.name === 'AudioWorkletNode' ? 2 : 1]
    : undefined

const noPropEdit = (reason: string): PropEditing => ({ reason, live: false })

/** Why the assignments to a property can't be edited as one value, if they can't. */
const writeProblem = (writes: (AnyNode | undefined)[]): string | undefined => {
  if (writes.some((w) => w?.type !== 'AssignmentExpression'))
    return "set in a way that can't be followed"
  if (writes.length > 1) return 'set in several places'
  if (writes[0] && writes[0].operator !== '=') return 'computed'
  return undefined
}

/** As `paramEditing`, for a property such as `type` or `loop`. */
export function propEditing(document: string, graph: Graph, id: string, prop: string): PropEditing {
  const node = graph.nodes.find((n) => n.id === id)
  if (!node?.source) return noPropEdit('the node has no source')
  if (node.group) return noPropEdit('part of a library object')
  const copies = copiesOf(graph, node)
  if (copies > 1) return noPropEdit(`one of ${copies} nodes made by this line`)
  const program = parseProgram(document)
  const options = optionsOf(program.at(node.source.start, node.source.end))

  const writes = (node.props[prop] ?? []).map((site) => program.at(site.start, site.end))
  const problem = writeProblem(writes)
  if (problem) return noPropEdit(problem)

  const creation = program.at(node.source.start, node.source.end)
  const live = node.instances.created === 1 && !constructorProps.includes(prop)
  const value: AnyNode | undefined =
    writes[0]?.right ??
    property(options, prop) ??
    (constructorProps.includes(prop) ? positional(creation) : undefined)
  if (!value) {
    if (!declarationOf(program, node.source)) return noPropEdit('not set by the code')
    return { addable: true, live }
  }
  const main = field(document, program, value, 'value', primitiveOf)
  if (!main) return noPropEdit('computed')
  return { main, live: live && (main.affects?.length ?? 0) <= 1 }
}
