// Wraps calls, constructions and property assignments so the runtime knows
// which source site is active:  __w.exit(__w.enter(7), <expression>)
// and numbers inside functions so they can be changed while playing:  __w.n(3, 150)
// A call that makes an audio node also says how many wrapped expressions are around
// it in its function, as in `list.push(new GainNode(ctx))`:  __w.enter(7, 1)
// A function with a JSDoc `@instrument` is made known by name after its declaration:
// __w.instrument("playKick", playKick, ["time", null], false), with the roles and `gate`
// No newlines are added, so line numbers in errors stay correct.
import {
  infosIn,
  instrumentsIn,
  numberOf,
  type Section,
  type SourceLiteral,
  type SourceSite,
  variableSlidersIn,
} from '@wada-wada/graph'
import { parse, type Node } from 'acorn'

// acorn's node union is awkward to walk generically
type AnyNode = Node & Record<string, any>

const isFunction = (n: AnyNode) => n.type.includes('Function')
const children = (node: AnyNode): AnyNode[] =>
  Object.values(node)
    .flat()
    .filter((c): c is AnyNode => !!c && typeof (c as AnyNode).type === 'string')

const suspends = (node: AnyNode): boolean =>
  node.type === 'AwaitExpression' ||
  node.type === 'YieldExpression' ||
  (!isFunction(node) && children(node).some(suspends))

const calledName = ({ callee }: AnyNode): string =>
  (callee.type === 'MemberExpression' ? callee.property : callee).name ?? ''

/** What `create…` makes that is no node. */
const NOT_NODES = /^create(Buffer|PeriodicWave|Element|ElementNS|TextNode|ObjectURL)$/

/**
 * `new GainNode(…)` or `ctx.createGain(…)`, and not a call that may make nodes inside. Also
 * `Module.createInstance(…)` of a Web Audio Module, or `loadJig(…)` of a Jig, which make their node
 * later, and give it back in a promise.
 */
const makesNode = (node: AnyNode) => {
  const { callee } = node
  const name = calledName(node)
  if (NOT_NODES.test(name)) return false
  return node.type === 'NewExpression'
    ? name.endsWith('Node')
    : (callee.type === 'MemberExpression' &&
        (/^create[A-Z]/.test(name) || name === 'createInstance')) ||
        // `loadJig(ctx, url)` of the library: a Jig, made later and given back in a promise
        (callee.type === 'Identifier' && name === 'loadJig')
}

function literals(node: AnyNode, offset: number): SourceLiteral[] {
  if (node.type === 'Literal')
    return [{ start: node.start + offset, end: node.end + offset, value: node.value }]
  if (isFunction(node) || node.type === 'CallExpression' || node.type === 'NewExpression') return []
  return children(node).flatMap((c) => literals(c, offset))
}

/** The variable and function that the code of `node` is in, given those around it. */
function namesAt(node: AnyNode, variable?: string, fn?: string) {
  if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier') {
    variable = node.id.name
    if (node.init && isFunction(node.init)) fn = variable
  }
  if (node.type === 'AssignmentExpression' && node.left.type === 'Identifier')
    variable = node.left.name
  if (node.type === 'FunctionDeclaration') fn = node.id?.name ?? fn
  if (isFunction(node)) variable = undefined
  return { variable, fn }
}

/** What is wrapped at `node`: a construction, a call (a whole chain when it ends in one), or an assignment to a property. */
function wrappedAt(
  node: AnyNode,
  chained: boolean,
): { kind: SourceSite['kind']; args: AnyNode[]; maker?: AnyNode } | undefined {
  if (node.type === 'NewExpression') return { kind: 'new', args: node.arguments, maker: node }
  if (node.type === 'AssignmentExpression')
    return node.left.type === 'MemberExpression'
      ? { kind: 'assign', args: [node.right] }
      : undefined
  const call: AnyNode | undefined =
    node.type === 'ChainExpression'
      ? node.expression.type === 'CallExpression'
        ? node.expression
        : undefined
      : node.type === 'CallExpression' && !chained && node.callee.type !== 'Super'
        ? node
        : undefined
  return call && { kind: 'call', args: call.arguments, maker: call }
}

/** A number in the source, `-8` as one. Its index is its id in the rewritten code. */
export interface SourceNumber {
  /** As the running code names it. */
  id: number
  start: number
  end: number
  value: number
  /** Inside a function, so it is read again on each call and can be changed. */
  live: boolean
}

/** A quoted string of the source, which may be a property that can be changed while playing. */
export interface SourceString {
  start: number
  end: number
  value: string
  /** Inside a function: the code may run it again, and write the old string back. */
  repeats: boolean
}

/** The names that a binding pattern declares: `a`, `{ a, b: [c] }`. */
function bindingNames(pattern: AnyNode | null): string[] {
  if (!pattern) return []
  switch (pattern.type) {
    case 'Identifier':
      return [pattern.name]
    case 'ObjectPattern':
      return pattern.properties.flatMap((p: AnyNode) =>
        bindingNames(p.type === 'RestElement' ? p.argument : p.value),
      )
    case 'ArrayPattern':
      return pattern.elements.flatMap(bindingNames)
    case 'RestElement':
      return bindingNames(pattern.argument)
    case 'AssignmentPattern':
      return bindingNames(pattern.left)
    default:
      return []
  }
}

/** The names that the top level of a module declares: what a later piece of code may use. */
function topLevelNames(ast: AnyNode): string[] {
  return (ast.body as AnyNode[]).flatMap((n) =>
    n.type === 'ImportDeclaration'
      ? n.specifiers.map((s: AnyNode) => s.local.name)
      : n.type === 'VariableDeclaration'
        ? n.declarations.flatMap((d: AnyNode) => bindingNames(d.id))
        : (n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id
          ? [n.id.name]
          : [],
  )
}

/**
 * The ids of the sites and numbers, by their place in the text: for a text whose running code
 * named them when it was in another order. Those not given are their place.
 */
export interface TraceIds {
  sites: readonly number[]
  numbers: readonly number[]
}

/** A statement of the top level, traced, and which of the sites and numbers of the text are its. */
export interface TracedStatement {
  code: string
  /** Its line in the text, from 0. */
  line: number
  /** Places in the text, from and to, of the sites and of the numbers in it. */
  sites: [number, number]
  numbers: [number, number]
}

export function trace({ file, source, offset, lineOffset }: Section, ids?: TraceIds) {
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
  const sites: SourceSite[] = []
  /** How many sites there are so far: their places in the text. */
  let count = 0
  const inserts: [position: number, group: number, order: number, text: string][] = []
  const numbers: SourceNumber[] = []
  const strings: SourceString[] = []
  // sites that report something when they run: a new node, or a connection
  const makes: number[] = []
  const connects: number[] = []

  const number = (node: AnyNode, value: number, live: boolean) => {
    const id = ids?.numbers[numbers.length] ?? numbers.length
    numbers.push({ id, start: node.start + offset, end: node.end + offset, value, live })
    if (!live) return
    // a number is always innermost: opened last and closed first
    inserts.push([node.start, 1, Infinity, `__w.n(${id}, `])
    inserts.push([node.end, 0, -Infinity, ')'])
  }

  const string = (node: AnyNode, repeats: boolean) => {
    if (node.type === 'Literal' && typeof node.value === 'string')
      strings.push({
        start: node.start + offset,
        end: node.end + offset,
        value: node.value,
        repeats,
      })
  }

  /** Notes the next site when it will report something. */
  const note = (maker?: AnyNode) => {
    if (!maker) return
    const next = ids?.sites[count] ?? count
    if (makesNode(maker)) makes.push(next)
    // a method of a class runs when something calls it: not to be waited for
    else if (calledName(maker) === 'connect' && !methods) connects.push(next)
  }
  let methods = 0

  const wrap = (
    node: AnyNode,
    site: Pick<SourceSite, 'kind' | 'variable' | 'fn' | 'literals'>,
    around?: number,
  ) => {
    const place = count++
    const id = ids?.sites[place] ?? place
    sites[id] = {
      file,
      start: node.start + offset,
      end: node.end + offset,
      line: node.loc!.start.line + lineOffset,
      ...site,
    }
    // same start: outer first. same end: inner first.
    inserts.push([
      node.start,
      1,
      place,
      `__w.exit(__w.enter(${around === undefined ? id : `${id}, ${around}`}), `,
    ])
    inserts.push([node.end, 0, -place, ')'])
  }

  // A function that is stringified, as `${worklet}` in a template, runs in another
  // realm, where `__w` does not exist: it is left as it is.
  const stringified = new Set<string>()
  const scan = (node: AnyNode) => {
    if (node.type === 'TemplateLiteral')
      for (const e of node.expressions) if (e.type === 'Identifier') stringified.add(e.name)
    for (const child of children(node)) scan(child)
  }
  scan(ast as unknown as AnyNode)

  // is `child` part of an `a?.b().c` chain, which must not be cut apart
  const inChain = (node: AnyNode, child: AnyNode, chained: boolean) =>
    node.type === 'ChainExpression' || (chained && (child === node.callee || child === node.object))

  // `chained`: part of such a chain
  const visit = (
    node: AnyNode,
    variable?: string,
    fn?: string,
    chained = false,
    inside = false,
    around = 0,
  ) => {
    if (node.type === 'FunctionDeclaration' && stringified.has(node.id?.name)) return
    const value = numberOf(node)
    if (value !== undefined) return number(node, value, inside)
    string(node, inside)
    inside ||= isFunction(node)
    const method = node.type === 'MethodDefinition' && node.kind === 'method'
    if (method) methods++
    ;({ variable, fn } = namesAt(node, variable, fn))
    if (isFunction(node)) around = 0

    const site = wrappedAt(node, chained)
    if (site && !suspends(node)) {
      note(site.maker)
      wrap(
        node,
        { kind: site.kind, variable, fn, literals: site.args.flatMap((a) => literals(a, offset)) },
        site.maker && makesNode(site.maker) ? around : undefined,
      )
      around++
    }

    for (const child of children(node)) {
      // `{ 7: a }` is a name, not a value
      if (child === node.key && !node.computed) continue
      visit(child, variable, fn, inChain(node, child, chained), inside, around)
    }
    if (method) methods--
  }
  // the top level one statement at a time: which sites and numbers are in each
  const ranges = (ast.body as unknown as AnyNode[]).flatMap((node) => {
    const [sitesFrom, numbersFrom] = [count, numbers.length]
    visit(node)
    if (node.type === 'EmptyStatement') return []
    const found: Omit<TracedStatement, 'code'> & { from: number; to: number } = {
      from: node.start,
      to: node.end,
      line: node.loc!.start.line - 1 + lineOffset,
      sites: [sitesFrom, count],
      numbers: [numbersFrom, numbers.length],
    }
    return [found]
  })

  // after an instrument is declared, it is made known by name. Not a site, and no newline.
  for (const { name, end, params, gate } of instrumentsIn(source)) {
    const roles = JSON.stringify(params.map((p) => p.role ?? null))
    inserts.push([
      end,
      2,
      0,
      `;__w.instrument(${JSON.stringify(name)}, ${name}, ${roles}, ${gate});`,
    ])
  }

  // a tagged `console.info(a, b)` says what it prints: `console.info(...__w.say("id", [a, b]))`.
  // What is put in at the start of the arguments comes before what wraps the first one, and
  // what closes comes after what closes the last one.
  for (const [i, { id, open, close }] of infosIn(source).entries()) {
    const say = `...__w.say(${JSON.stringify(id)}, [`
    if (open === close) {
      inserts.push([open, 1, -1e9 + i, `${say}])`])
      continue
    }
    inserts.push([open, 1, -1e9 + i, say])
    inserts.push([close, 0, 1 + i, '])'])
  }

  // a slider variable can be assigned, and is given a setter: `let  ` is as long as `const`,
  // so columns stay
  let text = source
  for (const { name, statement } of variableSlidersIn(source)) {
    text = `${text.slice(0, statement.start)}let  ${text.slice(statement.start + 5)}`
    const setter = `__w.variable(${JSON.stringify(name)}, (v) => (${name} = v));`
    const closed = source[statement.end - 1] === ';'
    inserts.push([statement.end, 2, 0, closed ? setter : `;${setter}`])
  }

  inserts.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
  /** The source from `from` to `to` with what is put into it, and not what goes around it. */
  const rewritten = (from: number, to: number) => {
    let code = ''
    let at = from
    for (const [position, group, , insert] of inserts) {
      // at its start only what opens, at its end only what closes
      if (position < from || position > to) continue
      if ((position === from && group === 0) || (position === to && group === 1)) continue
      code += text.slice(at, position) + insert
      at = position
    }
    return code + text.slice(at, to)
  }
  const statements: TracedStatement[] = ranges.map(({ from, to, ...rest }) => ({
    ...rest,
    code: rewritten(from, to),
  }))
  // `scope`: what the top level declares. `tail` makes it known when the file has run, for code that
  // is added to it while it plays: put after `code` by whoever runs it, on a line of its own.
  const scope = topLevelNames(ast as unknown as AnyNode)
  const tail = scope.length ? `\n;__w.scope?.({ ${scope.join(', ')} });` : ''
  const code = rewritten(0, source.length)
  return { code, scope, tail, sites, numbers, strings, makes, connects, statements }
}
