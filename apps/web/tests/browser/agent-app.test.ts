// The switch of the menu: the page of an agent is on or off as the user chooses.
import { beforeAll, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'

const one = (selector: string) => {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
type Wada = Record<string, (input?: unknown) => Promise<{ ok: boolean; error?: { code: string } }>>
const wada = () => (window as unknown as { wada?: Wada }).wada

beforeAll(async () => {
  const root = document.createElement('div')
  root.id = 'app'
  document.body.append(root)
  await import('../../src/main.ts')
  await vi.waitFor(() => one('canvas, .note'), 10_000)
}, 40_000)

const toggle = async (label: string) => {
  if (!document.querySelector('[data-menu]')) await userEvent.click(one('[data-action="menu"]'))
  await userEvent.click(one(`[data-menu-item="${label}"]`))
}

test('in development the page is on, and the menu switches it off and on', async () => {
  expect(wada()).toBeDefined()
  expect((await wada()!.describe!()).ok).toBe(true)
  await toggle('Allow an AI agent to control this page')
  expect((await wada()!.describe!()).error?.code).toBe('disabled')
  await toggle('Allow an AI agent to control this page')
  expect((await wada()!.describe!()).ok).toBe(true)
})

test('the page says that an agent is at work while a call lasts', async () => {
  // a run takes a while to be sure that audio started
  const call = wada()!.act!({ steps: [{ action: 'run' }] })
  await vi.waitFor(() => one('[data-agent-busy]'))
  await call
  await vi.waitFor(() => expect(document.querySelector('[data-agent-busy]')).toBeNull())
  await wada()!.act!({ steps: [{ action: 'stop' }] })
})

test('a silent run of the agent leaves the button for the user to play, and the user plays over it', async () => {
  await wada()!.act!({ steps: [{ action: 'run' }] })
  // the agent runs silently: for the user nothing plays
  expect(document.querySelector('[data-action="stop"]')).toBeNull()
  await userEvent.click(one('[data-action="run"]'))
  await vi.waitFor(() => one('[data-action="stop"]'))
  await userEvent.click(one('[data-action="stop"]'))
  await vi.waitFor(() => one('[data-action="run"]'))
})
