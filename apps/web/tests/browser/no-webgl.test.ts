// A browser that gives no WebGL or WebGPU: the code is the app.
import { beforeAll, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}

beforeAll(async () => {
  const original = Reflect.get(HTMLCanvasElement.prototype, 'getContext') as (
    this: HTMLCanvasElement,
    ...args: unknown[]
  ) => never
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    type: string,
    options?: unknown,
  ) {
    return /webgl|webgpu/.test(type) ? null : original.call(this, type, options)
  } as typeof HTMLCanvasElement.prototype.getContext)
  Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true })
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  await import('../../src/main.ts')
})

test('the code opens, says why, and works', async () => {
  await vi.waitFor(() => expect(one('.note').textContent).toContain('3D view unavailable'), 10_000)
  expect(one('.over').classList.contains('hidden')).toBe(false)
  await userEvent.click(one('[data-action="run"]'))
  await vi.waitFor(() => one('.monaco-editor'), 90_000)
}, 150_000)
