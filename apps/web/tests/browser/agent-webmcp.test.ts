// The tools of the API, offered to an agent of the browser. The browser is faked: only its shape is known.
import { afterEach, expect, test } from 'vite-plus/test'
import { registerWebMcp } from '../../src/agent/webmcp.ts'

type Tool = {
  name: string
  description: string
  inputSchema: { type: string }
  naturalLanguageProperties: { description: string; inputSchema: { type: string } }
  execute(input: unknown): Promise<{ content: { type: string; text: string }[] }>
}

const api = {
  describe: async () => ({ ok: true, what: 'app' }),
  snapshot: async () => ({ ok: true }),
  act: async (input: unknown) => ({ ok: true, got: input }),
  query: async () => ({ ok: true }),
  optimize: async () => ({ ok: true }),
  observe: async () => ({ ok: true }),
  check: async () => ({ ok: true }),
}

const globals = window as unknown as { toolManager?: unknown }
afterEach(() => {
  delete globals.toolManager
  delete (navigator as unknown as { modelContext?: unknown }).modelContext
})

test('with a tool manager, seven tools are registered and taken away by the signal', async () => {
  const tools: { tool: Tool; signal?: AbortSignal }[] = []
  globals.toolManager = {
    registerTool: async (tool: Tool, options?: { signal?: AbortSignal }) => {
      tools.push({ tool, signal: options?.signal })
    },
  }
  const unregister = registerWebMcp(api)!
  expect(tools.map((t) => t.tool.name)).toEqual([
    'wada_describe',
    'wada_snapshot',
    'wada_act',
    'wada_query',
    'wada_optimize',
    'wada_observe',
    'wada_check',
  ])
  const act = tools.find((t) => t.tool.name === 'wada_act')!.tool
  expect(act.inputSchema.type).toBe('object')
  expect(act.naturalLanguageProperties.inputSchema).toEqual(act.inputSchema)
  const answer = await act.execute({ steps: [] })
  expect(JSON.parse(answer.content[0]!.text)).toEqual({ ok: true, got: { steps: [] } })
  expect(tools.every((t) => t.signal?.aborted === false)).toBe(true)
  unregister()
  expect(tools.every((t) => t.signal?.aborted)).toBe(true)
})

test('with only a model context, the tools are registered on it and unregistered by name', () => {
  const names: string[] = []
  const gone: string[] = []
  ;(navigator as unknown as { modelContext: unknown }).modelContext = {
    registerTool: (tool: Tool) => void names.push(tool.name),
    unregisterTool: (name: string) => void gone.push(name),
  }
  const unregister = registerWebMcp(api)!
  expect(names).toHaveLength(7)
  unregister()
  expect(gone).toEqual(names)
})

test('without either, nothing is done and nothing is thrown', () => {
  expect(registerWebMcp(api)).toBeUndefined()
})

test('a tool that fails tells it, and does not throw into the browser', async () => {
  let tool: Tool | undefined
  globals.toolManager = {
    registerTool: async (t: Tool) => {
      if (t.name === 'wada_check') tool = t
    },
  }
  registerWebMcp({
    ...api,
    check: async () => {
      throw new Error('broken')
    },
  })
  const answer = await tool!.execute({})
  expect(JSON.parse(answer.content[0]!.text)).toMatchObject({
    ok: false,
    error: { code: 'exception' },
  })
})
