// A loaded document is warmed up, not played.
import { beforeAll, expect, test, vi } from 'vite-plus/test'
import { page, userEvent } from 'vite-plus/test/browser/context'
import { settled } from '../../../../vitest.wait.ts'
import { loadExample } from './menu.ts'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const count = (selector: string) => document.querySelectorAll(selector).length
/** The nodes that the 3D view has. */
const nodes = () =>
  Object.keys(
    (
      one('[data-view="3d"]') as HTMLElement & { view?: { cells(): Record<string, unknown> } }
    ).view?.cells() ?? {},
  ).length
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const wada = () =>
  (window as unknown as { wada: { snapshot(): Promise<{ document: string }> } }).wada

/**
 * Loads an example, and returns when it is the document, nothing says that it is still
 * loading, and the graph is at rest. How long that takes is up to the machine.
 */
async function loaded(name: string, look: () => unknown) {
  const was = (await wada().snapshot()).document
  await loadExample(name)
  await vi.waitFor(async () => expect((await wada().snapshot()).document).not.toBe(was), 20_000)
  await vi.waitFor(() => expect(count('[data-note="loading"]')).toBe(0), 30_000)
  await settled(look)
}

beforeAll(async () => {
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  await import('../../src/main.ts')
  await vi.waitFor(() => one('canvas, .note'), 10_000)
  await userEvent.keyboard('{Escape}')
  // loading it would hold up the first test
  await vi.waitFor(() => one('.monaco-editor'), 120_000)
}, 150_000)

test('a document loads at once, never half a graph', async () => {
  await vi.waitFor(() => expect(nodes()).toBeGreaterThan(0), 20_000)
  // another one, whose voices only come with its scheduler
  const seen = new Set<number>()
  let watching = true
  // what the document before it had is on screen until the new one is there
  const before = nodes()
  const watch = () => {
    if (nodes() !== before) seen.add(nodes())
    if (watching) requestAnimationFrame(watch)
  }
  watch()
  await loaded('test/timer-voices', nodes)
  watching = false
  expect([...seen].filter((n) => n > 0)).toEqual([nodes()])
})

test('the graph is there without playing, and Run keeps every node of it', async () => {
  await vi.waitFor(() => expect(nodes()).toBeGreaterThan(0), 20_000)
  // not playing: the button plays
  expect(document.querySelector('[data-action="stop"]')).toBeNull()
  // the sandbox of the warm-up is thrown away
  await vi.waitFor(() => expect(count('iframe')).toBe(0), { timeout: 30_000, interval: 200 })
  const cards = nodes()
  expect(cards).toBeGreaterThan(0)

  await userEvent.click(one('[data-action="run"]'))
  for (let i = 0; i < 20; i++) {
    expect(nodes()).toBeGreaterThanOrEqual(cards)
    await sleep(100)
  }
  expect(count('iframe')).toBe(1)
})

// a note in the header would make it higher, and all below it smaller
test('nothing moves while a document loads, also in a narrow window', async () => {
  await page.viewport(1100, 950)
  await sleep(300)
  const seen = new Set<string>()
  let watching = true
  const watch = () => {
    const { y, width, height } = one('.code').getBoundingClientRect()
    seen.add(`${y} ${width} ${height}`)
    if (watching) requestAnimationFrame(watch)
  }
  watch()
  await loaded('test/modulation-loop', () => one('.code').getBoundingClientRect().toJSON())
  watching = false
  expect([...seen]).toHaveLength(1)
  await page.viewport(1600, 950)
})
