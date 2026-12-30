// The panel of Run > Scenario…: a pasted scenario is run in the app, over a file of its own.
import { beforeAll, describe, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import addNode from '../scenarios/add_node.wada?raw'
import { reveal } from './menu.ts'

const one = <T extends Element = HTMLElement>(selector: string) => {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`no ${selector}`)
  return element
}
const wada = () =>
  (window as unknown as { wada: Record<string, (i?: unknown) => Promise<any>> }).wada
const run = async () => (await wada().snapshot()).run
const slots = () => Object.keys(localStorage).filter((k) => k.startsWith('wada-wada:local:'))
const text = () => one<HTMLTextAreaElement>('[data-scenario] textarea')
const textOf = (selector: string) => document.querySelector(selector)?.textContent?.trim() ?? ''
/** The parse errors, in the panel. */
const problems = () => textOf('[data-scenario-status]')
/** What runs now, and how it ended, in the notes of the page. */
const progress = () => textOf('[data-note="scenario"]')
const notice = () => textOf('[data-note="notice"]')

const close = () => userEvent.click(one('[data-scenario] [aria-label="Close"]'))

const record = () => one('[data-scenario-record]')

async function open() {
  if (document.querySelector('[data-scenario]')) return
  await reveal('Run')
  await userEvent.click(one('[data-menu-item="Scenario"]'))
  await vi.waitFor(() => one('[data-scenario]'))
}

const slider = () => one<HTMLInputElement>('[data-scenario] input[type=range]')
function setSpeed(position: number) {
  slider().value = String(position)
  slider().dispatchEvent(new Event('input', { bubbles: true }))
}

/** Puts a text in the panel and runs it, fast. */
async function play(scenario: string, expected = 'Scenario passed', where = notice) {
  await open()
  await userEvent.fill(text(), scenario)
  // 8×: not the full speed, or a long wait of a later test would end at once
  setSpeed(5)
  await userEvent.click(one('[data-scenario-run]'))
  await vi.waitFor(() => expect(where()).toContain(expected), 30_000)
}

describe('the scenario panel', () => {
  beforeAll(async () => {
    localStorage.clear()
    const root = document.createElement('div')
    root.id = 'app'
    document.body.append(root)
    await import('../../src/main.ts')
    await vi.waitFor(() => one('canvas'), 10_000)
    await vi.waitFor(() => expect(wada()).toBeTruthy(), 10_000)
  }, 40_000)

  test('parse errors show their line and open nothing', async () => {
    const before = slots()
    await play('bogus', "line 1: unknown verb 'bogus'", problems)
    expect(slots()).toEqual(before)
  })

  test('a pasted scenario runs, over a file of its own', async () => {
    const before = slots().length
    await play(addNode)
    expect(slots()).toHaveLength(before + 1)
  }, 60_000)

  test('a second Run reuses that file, and a newFile in it does too', async () => {
    const before = slots().length
    await play('newFile\nrun\nnewFile\nrun')
    expect(slots()).toHaveLength(before)
  }, 60_000)

  test('it runs over what the user plays', async () => {
    const button = document.querySelector('[data-action="run"]')
    if (button) await userEvent.click(button)
    await vi.waitFor(async () => expect((await run()).playing).toBe(true), 20_000)
    await play('run\nstop\nrun')
    expect((await run()).playing).toBe(true)
  }, 60_000)

  test('a scenario that does nothing of the source goes on in the open document', async () => {
    const [slotsBefore, documentBefore] = [slots(), (await wada().snapshot()).document]
    await play('run\nwait 20\nstop')
    expect(slots()).toEqual(slotsBefore)
    expect((await wada().snapshot()).document).toBe(documentBefore)
  }, 60_000)

  test('Stop ends a long wait', async () => {
    await open()
    await userEvent.fill(text(), 'wait 600000')
    await userEvent.click(one('[data-scenario-run]'))
    await vi.waitFor(() => expect(progress()).toContain('line 1: wait 600000'))
    await userEvent.click(one('[data-scenario-run]'))
    await vi.waitFor(() => expect(notice()).toBe('Scenario stopped'))
    expect(progress()).toBe('')
  })

  test('closing the panel leaves the scenario running', async () => {
    await open()
    await userEvent.fill(text(), 'wait 600000')
    await userEvent.click(one('[data-scenario-run]'))
    await userEvent.click(one('[data-scenario] [aria-label="Close"]'))
    await vi.waitFor(() => expect(document.querySelector('[data-scenario]')).toBeNull())
    await new Promise((r) => setTimeout(r, 200))
    expect(progress()).toContain('line 1: wait 600000')
    // the panel that comes back is the one of the run
    await open()
    expect(one('[data-scenario-run]').textContent?.trim()).toBe('Stop')
    await userEvent.click(one('[data-scenario-run]'))
    await vi.waitFor(() => expect(notice()).toBe('Scenario stopped'))
  })

  test('a failed expect is told with its line', async () => {
    await play('expect node nowhere', "Scenario, line 1: there is no node 'nowhere'")
  }, 60_000)

  test('keys in the panel stay there', async () => {
    await play(
      'setSource\nconst ctx = new AudioContext();\nconst osc = new OscillatorNode(ctx);\nosc.connect(ctx.destination);\nosc.start();\nend\nadd Keyboard\nrun',
    )
    const before = (await wada().snapshot()).document
    await userEvent.fill(text(), '')
    await userEvent.click(text())
    await userEvent.keyboard('b m az ')
    // an Alt from the field, with the pointer last over the view
    const view = one('[data-view="3d"]')
    view.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: 800, clientY: 400 }),
    )
    text().dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', bubbles: true }))
    await new Promise((r) => setTimeout(r, 100))
    expect(document.querySelector('[data-hexmenu] polygon')).toBeNull()
    expect((await run()).playing).toBe(true)
    expect((await wada().snapshot()).document).toBe(before)
    expect(text().value).toBe('b m az ')
  }, 60_000)

  test('wada.scenario records what is done in the app, and the panel opens with it', async () => {
    const scenario = (
      window as unknown as {
        wada: { scenario: Record<'record' | 'stop' | 'view' | 'open', () => string> }
      }
    ).wada.scenario
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    document.querySelector<HTMLElement>('[data-scenario] [aria-label="Close"]')?.click()
    scenario.record()
    await userEvent.keyboard('{Escape}')
    await wada().act({ steps: [{ action: 'add', nodeType: 'GainNode' }] })
    await userEvent.keyboard('{Escape}')
    await reveal('File')
    await userEvent.click(one('[data-menu-item="New file"]'))
    const text = scenario.stop()
    expect(text).toContain('open editor\n')
    expect(text).toContain('close editor\n')
    expect(text).toMatch(/add GainNode as \$\w+/)
    expect(text).toMatch(/newFile\n$/)
    expect(scenario.view()).toBe(text)
    expect(log).toHaveBeenCalledWith(text)
    log.mockRestore()
    scenario.open()
    await vi.waitFor(() =>
      expect(document.querySelector<HTMLTextAreaElement>('[data-scenario] textarea')?.value).toBe(
        text,
      ),
    )
  }, 60_000)

  test('n shows the panel, and Record fills it with what was done', async () => {
    document.querySelector<HTMLElement>('[data-scenario] [aria-label="Close"]')?.click()
    await vi.waitFor(() => expect(document.querySelector('[data-scenario]')).toBeNull())
    ;(document.activeElement as HTMLElement | null)?.blur()
    await reveal('File')
    await userEvent.click(one('[data-menu-item="New file"]'))
    ;(document.activeElement as HTMLElement | null)?.blur()
    await userEvent.keyboard('n')
    await vi.waitFor(() => one('[data-scenario]'))
    expect(record().textContent?.trim()).toBe('Record')
    await userEvent.click(record())
    expect(record().textContent?.trim()).toBe('Stop recording')
    // the panel may be closed while it records, and the page says that it does
    await close()
    await vi.waitFor(() => expect(progress()).toContain('Recording'))
    await wada().act({ steps: [{ action: 'add', nodeType: 'GainNode' }] })
    ;(document.activeElement as HTMLElement | null)?.blur()
    await userEvent.keyboard('n')
    await vi.waitFor(() => one('[data-scenario]'))
    await userEvent.click(record())
    expect(text().value).toContain('add GainNode as $')
    expect(record().textContent?.trim()).toBe('Record')
    expect(progress()).toBe('')
  }, 60_000)

  test('a recording of the console shows on the button', async () => {
    const { scenario } = (
      window as unknown as { wada: { scenario: Record<'record' | 'stop', () => void> } }
    ).wada
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    try {
      await open()
      scenario.record()
      expect(log).toHaveBeenCalledWith('recording: wada.scenario.stop() ends it')
      await vi.waitFor(() => expect(record().textContent?.trim()).toBe('Stop recording'))
      scenario.stop()
      await vi.waitFor(() => expect(record().textContent?.trim()).toBe('Record'))
    } finally {
      log.mockRestore()
    }
  })

  test('the speeds double from .25× to 8×, then there is no waiting', async () => {
    await open()
    const shown: string[] = []
    for (let i = 0; i <= Number(slider().max); i++) {
      setSpeed(i)
      await new Promise((r) => setTimeout(r))
      shown.push(textOf('[data-scenario] .speed'))
    }
    expect(shown).toEqual(['.25×', '.5×', '1×', '2×', '4×', '8×', 'FULL'])
    await userEvent.fill(text(), 'wait 600000')
    await userEvent.click(one('[data-scenario-run]'))
    await vi.waitFor(() => expect(notice()).toBe('Scenario passed'))
    setSpeed(2)
  })

  test('n hides the panel that it shows', async () => {
    await open()
    ;(document.activeElement as HTMLElement | null)?.blur()
    await userEvent.keyboard('n')
    await vi.waitFor(() => expect(document.querySelector('[data-scenario]')).toBeNull())
    await userEvent.keyboard('n')
    await vi.waitFor(() => one('[data-scenario]'))
    // the slider keeps the focus after a drag, and takes no letters
    await userEvent.click(slider())
    await userEvent.keyboard('n')
    await vi.waitFor(() => expect(document.querySelector('[data-scenario]')).toBeNull())
    await open()
    setSpeed(2)
  })

  test('Share makes a link that fills the panel, and runs nothing', async () => {
    await open()
    const shared = 'add GainNode as $g\n# ♫'
    await userEvent.fill(text(), shared)
    await userEvent.click(one('[data-scenario-share]'))
    await vi.waitFor(() => expect(notice()).toContain('link'), 5000)
    const link = one('[data-scenario]').dataset.link!
    expect(link).toContain('#scenario=A')
    await userEvent.fill(text(), '')
    await close()
    const before = slots().length
    location.hash = new URL(link).hash
    await vi.waitFor(() => expect(text().value).toBe(shared))
    // the address is that of the document again, so a reload does not lose it
    expect(location.hash).not.toContain('scenario')
    expect(progress()).toBe('')
    expect(slots()).toHaveLength(before)
  })

  test('a link that cannot be read says so', async () => {
    location.hash = '#scenario=nothing'
    await vi.waitFor(() => expect(notice()).toBe('This scenario link cannot be read'))
    expect(location.hash).not.toContain('scenario')
  })
})
