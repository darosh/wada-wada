// The computer keyboard: it plays what the selected keyboards of the graph are linked to.
import { flushSync, mount, unmount } from 'svelte'
import { expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import Instruments from '../../src/Instruments.svelte'
import { props } from './state.svelte.ts'

const given = (names: string[]) =>
  props({
    enabled: true,
    play: vi.fn(async () => 7),
    release: vi.fn(),
    keyboards: [{ id: 'k', names }],
    lit: () => {},
  })

test('a held note is released when the keyboard is deselected', async () => {
  const state = given(['p'])
  const component = mount(Instruments, { target: document.body, props: state })
  await userEvent.keyboard('{a>}')
  expect(state.play).toHaveBeenCalledWith('p', 60, 0.8)
  state.keyboards = [{ id: 'k', names: [] }]
  flushSync()
  await vi.waitFor(() => expect(state.release).toHaveBeenCalledWith(7))
  await userEvent.keyboard('{/a}')
  expect(state.release).toHaveBeenCalledTimes(1)
  void unmount(component)
})

test('with no keyboard selected, keys play nothing', async () => {
  const state = given([])
  const component = mount(Instruments, { target: document.body, props: state })
  await userEvent.keyboard('a')
  expect(state.play).not.toHaveBeenCalled()
  void unmount(component)
})

test('z and x shift the octave of the keyboard', async () => {
  const state = given(['p'])
  const component = mount(Instruments, { target: document.body, props: state })
  await userEvent.keyboard('x')
  await userEvent.keyboard('a')
  expect(state.play).toHaveBeenLastCalledWith('p', 72, 0.8)
  await userEvent.keyboard('zza')
  expect(state.play).toHaveBeenLastCalledWith('p', 48, 0.8)
  void unmount(component)
})

test('Shift holds a note that is let go until Shift is', async () => {
  const state = given(['p'])
  const component = mount(Instruments, { target: document.body, props: state })
  await userEvent.keyboard('{Shift>}{A>}{/A}')
  expect(state.play).toHaveBeenCalledWith('p', 60, 0.8)
  await new Promise((r) => setTimeout(r, 20))
  expect(state.release).not.toHaveBeenCalled()
  await userEvent.keyboard('{/Shift}')
  await vi.waitFor(() => expect(state.release).toHaveBeenCalledWith(7))
  void unmount(component)
})

test('z and x shift the octave with Shift held', async () => {
  const state = given(['p'])
  const component = mount(Instruments, { target: document.body, props: state })
  await userEvent.keyboard('{Shift>}{X}{A}{/Shift}')
  expect(state.play).toHaveBeenCalledWith('p', 72, 0.8)
  void unmount(component)
})
