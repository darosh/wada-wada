// The refresh button: what it says of typed code, and what it does with a click.
import type * as Monaco from 'monaco-editor'
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const wada = () =>
  (window as unknown as { wada: Record<string, (input?: unknown) => Promise<any>> }).wada
const restarts = async () => (await wada().snapshot()).run.restarts as number
const editor = () =>
  (one('.editor .host') as HTMLElement & { editor?: Monaco.editor.IStandaloneCodeEditor }).editor!
// the tooltip of the app takes the title off the button once it was pointed at
const tip = () => button().dataset.tip ?? button().title
const bubble = () => document.querySelector<HTMLElement>('.wada-tip')
const button = () => one('[data-action="refresh"]') as HTMLButtonElement

describe('the refresh button', () => {
  beforeAll(async () => {
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    await userEvent.click(one('[data-action="run"]'))
    await vi.waitFor(
      async () =>
        expect((await wada().snapshot()).run).toMatchObject({ playing: true, ready: true }),
      20_000,
    )
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(editor()).toBeTruthy(), 90_000)
  }, 150_000)

  test('is in step after a run, and a click runs again', async () => {
    await vi.waitFor(() => expect(button().dataset.sync).toBe('idle'))
    expect(tip()).toMatch(/^Run again \(/)
    const before = await restarts()
    await userEvent.click(button())
    // the run button shows it: the play turns once on its way to the stop
    await vi.waitFor(() =>
      expect(one('[data-action="stop"]').classList.contains('restarting')).toBe(true),
    )
    await vi.waitFor(async () => expect(await restarts()).toBe(before + 1), 10_000)
    const run = one('[data-action="stop"]')
    expect(run.dataset.tip ?? run.title).toMatch(/^Stop \(Space \/ /)
  }, 60_000)

  test('lights up for typed code that is not applied, and is disabled for code that does not parse', async () => {
    const code = editor().getValue()
    editor().setValue(`${code}\n// typed`)
    await vi.waitFor(() => expect(button().dataset.sync).toBe('apply'))
    expect(tip()).toMatch(/^Code changed, apply \(/)
    // said beside the button, with the key apart, and it stays while typing goes on
    await vi.waitFor(() =>
      expect(bubble()?.querySelector('span')?.textContent).toBe('Code changed, apply'),
    )
    expect(bubble()!.querySelector('kbd')!.hidden).toBe(false)
    expect(bubble()!.dataset.side).toBe('right')
    editor().setValue(`${code}\n(`)
    await vi.waitFor(() => expect(button().dataset.sync).toBe('broken'))
    expect(button().disabled).toBe(true)
    await vi.waitFor(() =>
      expect(bubble()?.querySelector('span')?.textContent).toMatch(/^The code does not parse\n/),
    )
    expect(bubble()!.querySelector('kbd')!.hidden).toBe(true)
    expect(button().getAttribute('aria-label')).toMatch(/^The code does not parse\n/)
    editor().setValue(`${code}\n// typed`)
    await vi.waitFor(() => expect(button().dataset.sync).toBe('apply'))
    await userEvent.click(button())
    await vi.waitFor(() => expect(button().dataset.sync).toBe('idle'), 30_000)
    // dealt with: the tooltip goes
    await vi.waitFor(() => expect(bubble()?.classList.contains('on')).toBe(false))
  }, 90_000)
})
