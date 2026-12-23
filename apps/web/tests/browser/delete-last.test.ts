// Deleting the last node leaves nothing to wait for: the loader must not sit there for the quiet time.
import { beforeAll, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const wada = () =>
  (window as unknown as { wada: Record<string, (input?: unknown) => Promise<any>> }).wada
const loading = () => !!document.querySelector('[data-note="loading"]')

beforeAll(async () => {
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  await import('../../src/main.ts')
  await vi.waitFor(() => one('canvas, .note'), 10_000)
  await userEvent.keyboard('{Escape}')
}, 90_000)

test('deleting the last nodes of a new file does not hold up the graph', async () => {
  await wada().act({ steps: [{ action: 'newFile' }] })
  await vi.waitFor(() => expect(loading()).toBe(false), 20_000)
  for (const node of ['osc', 'gain']) {
    const started = performance.now()
    await wada().act({ steps: [{ action: 'delete', node }] })
    await vi.waitFor(() => expect(loading()).toBe(false), 20_000)
    // the wait for a quiet graph is 2.5 s
    expect(performance.now() - started).toBeLessThan(1500)
  }
}, 60_000)
