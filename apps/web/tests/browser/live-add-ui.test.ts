// Adding a node from the menu of the 3D view to what plays, in the whole app, as a user does.
import type * as Monaco from 'monaco-editor'
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const wada = () =>
  (window as unknown as { wada: Record<string, (input?: unknown) => Promise<any>> }).wada
const restarts = async () => (await wada().snapshot()).run.restarts as number
const editor = () =>
  (one('.editor .host') as HTMLElement & { editor?: Monaco.editor.IStandaloneCodeEditor }).editor

async function addFromMenu(label: string) {
  await userEvent.click(one('[data-action="add-node"]'))
  await userEvent.click(one('[data-menu-item="Sources"]'))
  await userEvent.click(one(`[data-menu-item="${label}"]`))
  await vi.waitFor(() => expect(document.querySelector('[data-menu]')).toBeNull())
}

describe('adding from the menu to what plays', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
  })

  test('an oscillator from the menu does not run the document again, with the editor closed', async () => {
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(
      async () =>
        expect((await wada().snapshot()).run).toMatchObject({ playing: true, ready: true }),
      20_000,
    )
    await sleep(800)
    const frame = one('iframe')
    const before = await restarts()
    const nodes = (await wada().snapshot()).nodes.length
    await addFromMenu('Oscillator')
    await vi.waitFor(
      async () => expect((await wada().snapshot()).nodes.length).toBe(nodes + 1),
      10_000,
    )
    await sleep(1500)
    const snap = await wada().snapshot()
    expect(snap.run.ready).toBe(true)
    expect(await restarts()).toBe(before)
    expect(one('iframe')).toBe(frame)
  }, 150_000)

  test('and with the code over the view', async () => {
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(editor()).toBeTruthy(), 90_000)
    const frame = one('iframe')
    const before = await restarts()
    const nodes = (await wada().snapshot()).nodes.length
    await addFromMenu('Oscillator')
    await vi.waitFor(
      async () => expect((await wada().snapshot()).nodes.length).toBe(nodes + 1),
      10_000,
    )
    await sleep(1500)
    expect(await restarts()).toBe(before)
    expect(one('iframe')).toBe(frame)
    await userEvent.click(one('[data-action="stop"]'))
  }, 60_000)
})
