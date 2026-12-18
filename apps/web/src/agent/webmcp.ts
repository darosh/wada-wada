// The tools of the API for the agent of a browser, by WebMCP. The standard is young and its shape
// has moved: what is known of it is in this file alone, and a browser without it is left alone.
import { tools } from './schemas.ts'
import type { ActionSchema } from './types.ts'

/** The functions of `window.wada`, by the name of the tool. */
export type ToolFunctions = Record<ActionSchema['name'], (input?: never) => Promise<unknown>>

interface Descriptor {
  name: string
  description: string
  inputSchema: ActionSchema['input']
  naturalLanguageProperties: { description: string; inputSchema: ActionSchema['input'] }
  execute(input: unknown): Promise<{ content: { type: 'text'; text: string }[] }>
}

interface ToolManager {
  registerTool(tool: Descriptor, options?: { signal?: AbortSignal }): unknown
}
interface ModelContext {
  registerTool(tool: Descriptor): unknown
  unregisterTool?(name: string): void
}

const text = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
})

function descriptorOf(tool: ActionSchema, call: ToolFunctions[ActionSchema['name']]): Descriptor {
  return {
    name: `wada_${tool.name}`,
    description: tool.description,
    inputSchema: tool.input,
    naturalLanguageProperties: { description: tool.description, inputSchema: tool.input },
    async execute(input) {
      try {
        return text(await call(input as never))
      } catch (error) {
        // a tool answers in the way of the API, and does not throw into the browser
        return text({ ok: false, error: { code: 'exception', message: String(error) } })
      }
    },
  }
}

/**
 * Offers the seven tools to the browser. Gives the function that takes them away, or nothing when
 * the browser has no WebMCP.
 */
export function registerWebMcp(api: ToolFunctions): (() => void) | undefined {
  const manager = (window as unknown as { toolManager?: ToolManager }).toolManager
  const context = (navigator as unknown as { modelContext?: ModelContext }).modelContext
  const all = tools.map((tool) => descriptorOf(tool, api[tool.name]))
  if (typeof manager?.registerTool === 'function') {
    // a tool is taken away by aborting the signal it was given
    const controller = new AbortController()
    for (const tool of all)
      void Promise.resolve(manager.registerTool(tool, { signal: controller.signal }))
    return () => controller.abort()
  }
  if (typeof context?.registerTool === 'function') {
    for (const tool of all) void Promise.resolve(context.registerTool(tool)).catch(() => {})
    return () => {
      for (const tool of all) context.unregisterTool?.(tool.name)
    }
  }
  return undefined
}
