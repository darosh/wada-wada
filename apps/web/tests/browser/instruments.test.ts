// The computer keyboard: it plays what the selected keyboards of the graph are linked to.
import { flushSync, mount, unmount } from 'svelte'
import { expect, test, vi } from 'vite-plus/test'
import { userEvent } from 'vite-plus/test/browser/context'
import Instruments from '../../src/Instruments.svelte'
import { props } from './state.svelte.ts'

const given = (routed: string[]) =>
  props({
    instruments: [
      { name: 'p', pitch: 'midi' as const, gate: true, description: '', start: 0, end: 0 },
    ],
    enabled: true,
    play: vi.fn(async () => 7),
    release: vi.fn(),
    routed,
    lit: () => {},
  })

test('a held note is released when the keyboard is deselected', async () => {
  const state = given(['p'])
  const component = mount(Instruments, { target: document.body, props: state })
  await userEvent.keyboard('{a>}')
  expect(state.play).toHaveBeenCalledWith('p', 60, 0.8)
  state.routed = []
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
