// The small panels of the page, mounted alone: the device cards, the layout search, the agent's log.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import { themeNames, themeOf } from '@wada-wada/ui-3d'
import AgentSession from '../../src/AgentSession.svelte'
import HotkeysPanel from '../../src/HotkeysPanel.svelte'
import DeviceMenus from '../../src/DeviceMenus.svelte'
import Optimizer from '../../src/Optimizer.svelte'
import { LOG_KEY, logCall } from '../../src/agent/log.ts'
import type { Optimization } from '../../src/layout-ga/client.ts'
import { props } from './state.svelte.ts'

const theme = themeOf(themeNames[0])
const mounted: object[] = []
const show = <P extends Record<string, any>>(component: any, state: P) => {
  const instance = mount(component, { target: document.body, props: state })
  mounted.push(instance)
  return instance
}
const text = () => document.body.textContent ?? ''
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('button')]
const button = (label: string | RegExp) =>
  buttons().find((b) =>
    typeof label === 'string' ? b.textContent?.trim() === label : label.test(b.textContent ?? ''),
  )!

beforeEach(() => localStorage.clear())
afterEach(() => {
  for (const instance of mounted.splice(0)) void unmount(instance)
  localStorage.clear()
})

// ---- DeviceMenus

const cards = () => ({
  theme,
  confirming: undefined as { node: string; label: string } | undefined,
  midiDevices: undefined as { node: string; names: string[]; chosen: string } | undefined,
  inputDevices: undefined as { node: string; names: string[]; chosen: string } | undefined,
  outputs: undefined as { node: string; devices: { id: string; label: string }[] } | undefined,
  output: undefined as string | undefined,
  onconfirm: vi.fn(),
  onmidi: vi.fn(),
  oninput: vi.fn(),
  onoutput: vi.fn(),
  oncancel: vi.fn(),
})

test('with nothing to choose there is no card', () => {
  show(DeviceMenus, props(cards()))
  expect(document.querySelector('[role=menu],[role=alertdialog]')).toBeNull()
})

test('a device that needs the sandbox open says so, and can be confirmed or left', async () => {
  const state = props({ ...cards(), confirming: { node: 'destination#2', label: 'Speakers' } })
  show(DeviceMenus, state)
  expect(document.querySelector('[role=alertdialog]')?.textContent).toContain('Speakers')
  await userEvent.click(button(/Lower security/))
  expect(state.onconfirm).toHaveBeenCalledWith('destination#2', 'Speakers')
  await userEvent.click(button('Cancel'))
  expect(state.oncancel).toHaveBeenCalledOnce()
})

test('the MIDI devices of a node are listed after "all devices", the one it has marked', async () => {
  const state = props({
    ...cards(),
    midiDevices: { node: 'midi:a', names: ['Keys', 'Pad'], chosen: 'Keys' },
  })
  show(DeviceMenus, state)
  expect(buttons().map((b) => b.textContent?.trim())).toEqual([
    'All devices',
    'Keys',
    'Pad',
    'Cancel',
  ])
  expect(button('Keys').classList.contains('on')).toBe(true)
  await userEvent.click(button('Pad'))
  expect(state.onmidi).toHaveBeenCalledWith('midi:a', 'Pad')
  await userEvent.click(button('All devices'))
  expect(state.onmidi).toHaveBeenLastCalledWith('midi:a', '')
})

test('a device that the node has but is not connected is still listed', async () => {
  const state = props({
    ...cards(),
    midiDevices: { node: 'midi:a', names: ['Pad'], chosen: 'Gone' },
  })
  show(DeviceMenus, state)
  await userEvent.click(button(/Gone \(not connected\)/))
  expect(state.onmidi).toHaveBeenCalledWith('midi:a', 'Gone')
})

test('the inputs of a node are listed after the default device, the one it has marked', async () => {
  const state = props({
    ...cards(),
    inputDevices: { node: 'mic', names: ['Built-in', 'Interface'], chosen: 'Interface' },
  })
  show(DeviceMenus, state)
  expect(buttons().map((b) => b.textContent?.trim())).toEqual([
    'Default device',
    'Built-in',
    'Interface',
    'Cancel',
  ])
  expect(button('Interface').classList.contains('on')).toBe(true)
  await userEvent.click(button('Built-in'))
  expect(state.oninput).toHaveBeenCalledWith('mic', 'Built-in')
  await userEvent.click(button('Default device'))
  expect(state.oninput).toHaveBeenLastCalledWith('mic', '')
})

test('outputs are listed with the one in use marked, and the default is chosen as no name', async () => {
  const state = props({
    ...cards(),
    outputs: {
      node: 'destination#2',
      devices: [
        { id: 'default', label: 'Default' },
        { id: 'b', label: 'Buds' },
      ],
    },
    output: undefined as string | undefined,
  })
  show(DeviceMenus, state)
  expect(button('Default').classList.contains('on')).toBe(true)
  await userEvent.click(button('Buds'))
  expect(state.onoutput).toHaveBeenCalledWith('destination#2', 'Buds')
  await userEvent.click(button('Default'))
  expect(state.onoutput).toHaveBeenLastCalledWith('destination#2', '')
  state.output = 'Buds'
  flushSync()
  expect(button('Buds').classList.contains('on')).toBe(true)
  expect(button('Default').classList.contains('on')).toBe(false)
})

// ---- Optimizer

const run = (change: Partial<Optimization> = {}): Optimization => ({
  generation: 4,
  generations: 20,
  progress: 0.2,
  overall: { cost: 1234567, cells: {} } as never,
  from: 2469134,
  elapsed: 5000,
  found: 3,
  done: false,
  ...change,
})

const optimizer = (change: Partial<Optimization> = {}) =>
  props({ run: run(change), theme, left: 40, faded: false, oncancel: vi.fn(), onclose: vi.fn() })

test('a search under way shows how far it is, with a guess for the time left, and can be cancelled', async () => {
  const state = optimizer()
  show(Optimizer, state)
  expect(text()).toContain('Optimizing layout')
  expect(text()).toContain('4 / 20')
  expect(text()).toContain('1,234,567')
  expect(text()).toContain('−50%')
  expect(text()).toMatch(/5 s\s*\/\s*20 s left/)
  expect(document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')).toBe('0.2')
  expect(document.querySelector('aside')?.style.left).toBe('40px')
  await userEvent.click(button('Cancel'))
  expect(state.oncancel).toHaveBeenCalledOnce()
})

test('the time left is not guessed before there is a start', () => {
  show(Optimizer, optimizer({ elapsed: 200, progress: 0 }))
  expect(text()).toContain('…')
})

test('a finished search can be closed, and shows an error', async () => {
  const state = optimizer({ done: true, progress: 1, error: 'the search failed: boom', from: 0 })
  show(Optimizer, state)
  expect(text()).toContain('Layout optimized')
  expect(text()).toContain('the search failed: boom')
  expect(text()).not.toContain('left')
  expect(text()).not.toContain('−')
  await userEvent.click(button('Close'))
  expect(state.onclose).toHaveBeenCalledOnce()
})

test('a faded panel is of the hud that sleeps', () => {
  show(Optimizer, optimizer())
  expect(document.querySelector('aside')?.classList.contains('faded')).toBe(false)
  const faded = props({ run: run(), theme, left: 0, faded: true, oncancel() {}, onclose() {} })
  show(Optimizer, faded)
  expect(document.querySelectorAll('aside')[1]?.classList.contains('faded')).toBe(true)
})

// ---- AgentSession

const agent = () => props({ onclose: vi.fn() })

test('with no calls it says so, and there is nothing to clear', () => {
  show(AgentSession, agent())
  expect(text()).toContain('no calls yet')
  expect(text()).toContain('Nothing yet')
  expect(button('Clear').disabled).toBe(true)
})

test('calls show as they come, with the steps of an act and their errors', async () => {
  const state = agent()
  show(AgentSession, state)
  // the page listens to the log once its effects have run
  flushSync()
  const at = Date.now()
  logCall('observe', { what: 'graph', depth: 2 }, { ok: true }, 12, at)
  logCall(
    'act',
    {
      steps: [
        { action: 'setCode', code: 'play()\nstop()\n' },
        { action: 'setCode', code: '' },
        { action: 'upload', base64: 'AAAA' },
        { action: 'connect', from: 'a', to: 'b' },
        { action: 'run' },
      ],
    },
    {
      ok: false,
      error: { code: 'failed' },
      steps: [
        { ok: true },
        { ok: true },
        { ok: true },
        { ok: false, error: { code: 'no-node', message: 'no b' } },
      ],
    },
    40,
    at + 1000,
  )
  await vi.waitFor(() => expect(text()).toContain('2 calls'))
  expect(text()).toContain('what=graph depth=2')
  expect(text()).toContain('5 steps')
  expect(text()).toContain('2 lines: play()')
  expect(text()).toContain('0 lines')
  expect(text()).toContain('3 bytes')
  expect(text()).toContain('from=a to=b')
  expect(text()).toContain('no-node: no b')
  expect(text()).toContain('12 ms')
  expect(document.querySelectorAll('.call.failed')).toHaveLength(1)
  // a step that has no result yet shows a dot
  expect(document.querySelectorAll('.step .mark')[4]?.textContent).toBe('·')
  expect(document.querySelectorAll('.step.failed')).toHaveLength(1)

  await userEvent.click(button('Clear'))
  await vi.waitFor(() => expect(text()).toContain('no calls yet'))
  expect(localStorage.getItem(LOG_KEY)).toBeNull()
  await userEvent.click(button('✕'))
  expect(state.onclose).toHaveBeenCalledOnce()
})

test('a call of one line has "1 line" and a call of one step has "1 step"', () => {
  logCall('act', { steps: [{ action: 'setCode', code: 'x' }] }, { ok: true, steps: [{ ok: true }] })
  show(AgentSession, agent())
  expect(text()).toContain('1 step')
  expect(text()).toContain('1 line:')
})

// ---- HotkeysPanel

test('the hotkeys are a table of keys of this platform, and it closes', async () => {
  const state = props({ onclose: vi.fn() })
  show(HotkeysPanel, state)
  expect(text()).toContain('Hotkeys')
  expect(text()).toContain('Play or stop')
  expect(text()).toContain('Undo')
  expect(document.querySelectorAll('kbd').length).toBeGreaterThan(20)
  // Mod is told by the platform: never left as it is written in the list
  expect(text()).not.toContain('Mod')
  await userEvent.click(button('✕'))
  expect(state.onclose).toHaveBeenCalledOnce()
})
