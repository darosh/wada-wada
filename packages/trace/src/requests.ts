// The requests that a script will make to other hosts, found in its syntax tree before it runs.
// Only what is plain: a string, a template without parts, a `const` of either. A URL that is
// worked out at run time is not seen here, and the sandbox reports it as blocked when it is used.
import { parse } from 'acorn'
import { libraryOf } from '@wada-wada/graph'

/** What a request is for, as in the policy of the sandbox. */
export type RequestRole = 'script' | 'connect' | 'media'

export interface HostRequest {
  url: string
  role: RequestRole
  /** The place of the argument in the source. */
  start: number
  end: number
}

// acorn's node union is awkward to walk generically
type AnyNode = any

const ABSOLUTE = /^https?:\/\//

const NEW_ROLES: Record<string, RequestRole> = {
  Worker: 'script',
  SharedWorker: 'script',
  EventSource: 'connect',
  Audio: 'media',
}

function text(node: AnyNode, consts: Map<string, string>): string | undefined {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0)
    return node.quasis[0].value.cooked ?? undefined
  if (node?.type === 'Identifier') return consts.get(node.name)
  return undefined
}

/** The requests of a source, in the order of the source. Never throws: a source that acorn rejects has none. */
export function requestsOf(source: string): HostRequest[] {
  let ast: AnyNode
  try {
    ast = parse(source, {
      ecmaVersion: 'latest',
      sourceType: 'module',
      allowAwaitOutsideFunction: true,
    })
  } catch {
    return []
  }
  // names that are a string and are never assigned again
  const consts = new Map<string, string>()
  const walk = (node: AnyNode, visit: (node: AnyNode) => void) => {
    if (!node || typeof node.type !== 'string') return
    visit(node)
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) for (const item of value) walk(item, visit)
      else if (value && typeof value === 'object') walk(value, visit)
    }
  }
  walk(ast, (node) => {
    if (node.type === 'VariableDeclaration' && node.kind === 'const')
      for (const d of node.declarations)
        if (d.id.type === 'Identifier' && d.init?.type !== 'Identifier') {
          const value = text(d.init, consts)
          if (value !== undefined) consts.set(d.id.name, value)
        }
  })

  const found: HostRequest[] = []
  const add = (argument: AnyNode, role: RequestRole) => {
    const url = text(argument, consts)
    // the libraries are not fetched: the sandbox puts its own copy in the place of the address
    if (url && ABSOLUTE.test(url) && !libraryOf(url))
      found.push({ url, role, start: argument.start, end: argument.end })
  }
  walk(ast, (node) => {
    switch (node.type) {
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
      case 'ExportNamedDeclaration':
      case 'ImportExpression':
        if (node.source) add(node.source, 'script')
        break
      case 'CallExpression': {
        const { callee } = node
        if (callee.type === 'Identifier' && callee.name === 'fetch')
          add(node.arguments[0], 'connect')
        // a Jig is a URL whose code runs (`loadJig(ctx, url)` of the library)
        else if (callee.type === 'Identifier' && callee.name === 'loadJig')
          add(node.arguments[1], 'script')
        else if (callee.type === 'MemberExpression' && callee.property.name === 'addModule')
          add(node.arguments[0], 'script')
        break
      }
      case 'NewExpression': {
        const role = node.callee.type === 'Identifier' ? NEW_ROLES[node.callee.name] : undefined
        if (role) add(node.arguments[0], role)
        break
      }
      case 'AssignmentExpression':
        if (node.left.type === 'MemberExpression' && node.left.property.name === 'src')
          add(node.right, 'media')
        break
    }
  })
  return found.toSorted((a, b) => a.start - b.start)
}
