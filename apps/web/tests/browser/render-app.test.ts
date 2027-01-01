// Render video in the whole app: the Render button before Run in the scenario panel renders the scenario of the panel, or says why it does not.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { reveal } from './menu.ts'

const one = <T extends Element = HTMLElement>(selector: string) => {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const textOf = (selector: string) => document.querySelector(selector)?.textContent?.trim() ?? ''
const notice = () => textOf('[data-note="notice"]')
const text = () => one<HTMLTextAreaElement>('[data-scenario] textarea')
const playing = () => document.querySelector('[data-action="stop"]') !== null

async function panel(scenario: string) {
  if (!document.querySelector('[data-scenario]')) {
    await reveal('Run')
    await userEvent.click(one('[data-menu-item="Scenario"]'))
    await vi.waitFor(() => one('[data-scenario]'))
  }
  await userEvent.fill(text(), scenario)
}

describe('render video', () => {
  beforeAll(async () => {
    localStorage.clear()
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
  }, 40_000)

  test('the Render button before Run in the scenario panel renders the scenario, shows REC render, and ends with the name of the file', async () => {
    await panel('run\nwait 2000\nstop')
    await userEvent.click(one('[data-scenario-render]'))
    await vi.waitFor(() => expect(textOf('.recording')).toMatch(/REC render/), 20_000)
    // Play is not there to press again, and Render is taken
    expect(one<HTMLButtonElement>('[data-scenario-render]').disabled).toBe(true)
    await vi.waitFor(() => expect(notice()).toMatch(/^Rendered .*\.mp4$/), 60_000)
    expect(document.querySelector('.recording')).toBeNull()
    expect(playing()).toBe(false)
    expect(one<HTMLButtonElement>('[data-scenario-render]').disabled).toBe(false)
  }, 90_000)

  test('a patch that changes after run is refused with its line, and nothing starts', async () => {
    await panel('run\nwait 1000\nadd GainNode as g\nstop')
    await userEvent.click(one('[data-scenario-render]'))
    await vi.waitFor(() => expect(notice()).toMatch(/line 3.*not rendered/), 10_000)
    expect(playing()).toBe(false)
  }, 30_000)

  test('Stop ends a render and saves nothing', async () => {
    await panel('run\nwait 20000\nstop')
    await userEvent.click(one('[data-scenario-render]'))
    await vi.waitFor(() => expect(textOf('.recording')).toMatch(/REC render/), 20_000)
    await vi.waitFor(() => one('[data-action="stop"]'), 20_000)
    await userEvent.click(one('[data-action="stop"]'))
    await vi.waitFor(() => expect(notice()).toBe('Render stopped'), 20_000)
    expect(playing()).toBe(false)
  }, 60_000)
})
