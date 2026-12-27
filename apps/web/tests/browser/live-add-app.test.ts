// Adding a node to a running new file, in the whole app: with the code over the view or not, and with
// the layout block (@wada) that the app writes once something has a place.
import type * as Monaco from 'monaco-editor'
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import newFile from '../../src/example-new.js?raw'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const editor = () =>
  (one('.editor .host') as HTMLElement & { editor?: Monaco.editor.IStandaloneCodeEditor }).editor!
const wada = () =>
  (window as unknown as { wada: Record<string, (input?: unknown) => Promise<any>> }).wada
const restarts = async () => (await wada().snapshot()).run.restarts as number

/** Types the new file, runs it, and waits until it plays. */
async function play() {
  editor().setValue(newFile)
  await vi.waitFor(() => expect(document.querySelector('[data-note="loading"]')).toBeNull(), 12_000)
  await userEvent.click(one('[data-action="run"]'))
  await vi.waitFor(
    async () => expect((await wada().snapshot()).run).toMatchObject({ playing: true, ready: true }),
    15_000,
  )
  await sleep(500)
}

async function addOscillator() {
  const frame = one('iframe')
  const before = await restarts()
  const result = await wada().act({ steps: [{ action: 'add', nodeType: 'OscillatorNode' }] })
  expect(result).toMatchObject({ ok: true, steps: [{ ok: true }] })
  await vi.waitFor(async () => expect((await wada().snapshot()).run.ready).toBe(true), 10_000)
  await sleep(800)
  expect(await restarts()).toBe(before)
  expect(one('iframe')).toBe(frame)
}

describe('adding to a running new file', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(editor()).toBeTruthy(), 90_000)
  }, 150_000)

  test('with the code over the view', async () => {
    await play()
    await addOscillator()
    await userEvent.click(one('[data-action="stop"]'))
  })

  test('with the layout block written', async () => {
    await play()
    await wada().act({ steps: [{ action: 'move', node: 'osc', cell: [6, 2] }] })
    await vi.waitFor(() => expect(editor().getValue()).toContain('@wada'), 5_000)
    await addOscillator()
    await userEvent.click(one('[data-action="stop"]'))
  })

  test('with the code closed', async () => {
    await userEvent.keyboard('{Escape}')
    await sleep(300)
    await play()
    await addOscillator()
    await userEvent.click(one('[data-action="stop"]'))
  })
})
