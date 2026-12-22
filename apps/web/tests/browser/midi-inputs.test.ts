// MIDI devices play what their nodes are connected to, through a component with no picture.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, expect, test, vi } from 'vite-plus/test'
import MidiInputs from '../../src/MidiInputs.svelte'
import { props } from './state.svelte.ts'

class FakeAccess extends EventTarget {
  inputs = new Map<
    string,
    { name: string; onmidimessage: ((e: { data: Uint8Array }) => void) | null }
  >()
  add(id: string, name: string) {
    this.inputs.set(id, { name, onmidimessage: null })
  }
  send(id: string, ...bytes: number[]) {
    this.inputs.get(id)!.onmidimessage?.({ data: new Uint8Array(bytes) })
  }
}

let component: object | undefined
afterEach(() => {
  if (component) void unmount(component)
  component = undefined
  vi.unstubAllGlobals()
})

async function setup(options: { enabled?: boolean; inputs?: any[]; refuse?: boolean } = {}) {
  const access = new FakeAccess()
  access.add('1', 'Keys')
  access.add('2', 'Pad')
  const request = vi.fn(async () => {
    if (options.refuse) throw new Error('no')
    return access
  })
  vi.stubGlobal('navigator', { requestMIDIAccess: request })
  const state = props({
    enabled: options.enabled ?? true,
    play: vi.fn(async () => 5),
    release: vi.fn(),
    glow: vi.fn(),
    heard: vi.fn(),
    inputs: options.inputs ?? [{ id: 'midi:a', channel: 0, device: '', names: ['piano'] }],
  })
  component = mount(MidiInputs, { target: document.body, props: state })
  flushSync()
  if (!options.refuse && state.inputs.length && state.enabled)
    await vi.waitFor(() => expect(access.inputs.get('1')!.onmidimessage).toBeTypeOf('function'))
  return { access, state, request }
}

test('a note on plays the instruments of the node, and a note off releases it', async () => {
  const { access, state } = await setup()
  access.send('1', 0x90, 60, 127)
  expect(state.play).toHaveBeenCalledWith('piano', 60, 1)
  expect(state.glow).toHaveBeenCalledWith('midi:a', 1, true)
  expect(state.heard).toHaveBeenCalledWith('midi:a', 60, true)
  // the same note again while it is held is no new glow
  access.send('1', 0x90, 60, 100)
  expect(state.glow).toHaveBeenCalledTimes(1)
  access.send('1', 0x80, 60, 0)
  await vi.waitFor(() => expect(state.release).toHaveBeenCalledWith(5))
  expect(state.glow).toHaveBeenLastCalledWith('midi:a', 1, false)
  expect(state.heard).toHaveBeenLastCalledWith('midi:a', 60, false)
  // a note off of a note that is not held shows nothing
  access.send('1', 0x80, 61, 0)
  expect(state.glow).toHaveBeenCalledTimes(2)
})

test('all notes off ends what sounds on the channel', async () => {
  const { access, state } = await setup()
  access.send('1', 0x91, 60, 100)
  access.send('1', 0x91, 64, 100)
  access.send('1', 0x92, 67, 100)
  access.send('1', 0xb1, 123, 0)
  await vi.waitFor(() => expect(state.release).toHaveBeenCalledTimes(2))
  expect(state.heard).toHaveBeenCalledWith('midi:a', 60, false)
  expect(state.heard).toHaveBeenCalledWith('midi:a', 64, false)
  expect(state.heard).not.toHaveBeenCalledWith('midi:a', 67, false)
})

test('a node hears only its channel and its device', async () => {
  const { access, state } = await setup({
    inputs: [{ id: 'midi:a', channel: 2, device: 'Pad', names: ['piano'] }],
  })
  access.send('1', 0x91, 60, 100)
  access.send('2', 0x90, 60, 100)
  expect(state.play).not.toHaveBeenCalled()
  access.send('2', 0x91, 60, 100)
  expect(state.play).toHaveBeenCalledOnce()
})

test('a node that plays nothing yet still shows what it hears', async () => {
  const { access, state } = await setup({
    inputs: [{ id: 'midi:a', channel: 0, device: '', names: [] }],
  })
  access.send('1', 0x90, 60, 100)
  expect(state.heard).toHaveBeenCalledWith('midi:a', 60, true)
  expect(state.play).not.toHaveBeenCalled()
})

test('messages that mean nothing are ignored', async () => {
  const { access, state } = await setup()
  access.send('1', 0xe0, 0, 64)
  access.send('1', 0xf8)
  expect(state.glow).not.toHaveBeenCalled()
})

test('nothing is heard while playing is off, and no access is asked for', async () => {
  const { request, state } = await setup({ enabled: false })
  expect(request).not.toHaveBeenCalled()
  expect(state.play).not.toHaveBeenCalled()
  const none = await setup({ inputs: [] })
  expect(none.request).not.toHaveBeenCalled()
})

test('a refused access leaves the node there, silent', async () => {
  const { state, request } = await setup({ refuse: true })
  await vi.waitFor(() => expect(request).toHaveBeenCalled())
  expect(state.play).not.toHaveBeenCalled()
})

test('a device that goes away ends its notes, and the cables changing ends them too', async () => {
  const { access, state } = await setup()
  access.send('1', 0x90, 60, 100)
  await vi.waitFor(() => expect(state.play).toHaveBeenCalled())
  access.dispatchEvent(Object.assign(new Event('statechange'), { port: { state: 'connected' } }))
  expect(state.release).not.toHaveBeenCalled()
  access.dispatchEvent(Object.assign(new Event('statechange'), { port: { state: 'disconnected' } }))
  await vi.waitFor(() => expect(state.release).toHaveBeenCalledWith(5))
  expect(state.heard).toHaveBeenLastCalledWith('midi:a', 60, false)

  access.send('1', 0x90, 62, 100)
  await vi.waitFor(() => expect(state.play).toHaveBeenCalledTimes(2))
  state.inputs = [{ id: 'midi:a', channel: 0, device: '', names: ['organ'] }]
  flushSync()
  await vi.waitFor(() => expect(state.release).toHaveBeenCalledTimes(2))
})

test('turning off releases what is held and stops listening', async () => {
  const { access, state } = await setup()
  access.send('1', 0x90, 60, 100)
  await vi.waitFor(() => expect(state.play).toHaveBeenCalled())
  state.enabled = false
  flushSync()
  await vi.waitFor(() => expect(state.release).toHaveBeenCalledWith(5))
  expect(access.inputs.get('1')!.onmidimessage).toBeNull()
})
