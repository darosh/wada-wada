// The choice of an output device and of the device of a MIDI node.
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { Devices } from '../../src/devices.svelte.ts'
import type { Session } from '../../src/session.svelte.ts'
import type { Workspace } from '../../src/workspace.svelte.ts'

interface FakeSession {
  outputDevices: Record<string, string>
  playing: boolean
  graph: { nodes: { id: string; event?: unknown }[] }
  setSink: ReturnType<typeof vi.fn>
  run: ReturnType<typeof vi.fn>
}

function setup(saved?: string) {
  if (saved) localStorage.setItem('wada-wada:outputs', JSON.stringify({ destination: saved }))
  const session: FakeSession = {
    outputDevices: {},
    playing: false,
    graph: { nodes: [] },
    setSink: vi.fn(async () => undefined),
    run: vi.fn(async () => undefined),
  }
  const workspace = { refused: 'old', code: 'play()' }
  const apply = vi.fn(() => true)
  const devices = new Devices(session as never as Session, workspace as Workspace, apply)
  return { session, workspace, apply, devices }
}

const denied = () => Object.assign(new Error('denied'), { name: 'NotAllowedError' })
const port = (name: string) => ({ name })
const stubMedia = (media: Partial<MediaDevices> | undefined) =>
  vi.stubGlobal('navigator', { mediaDevices: media })

beforeEach(() => localStorage.clear())
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

test('the devices of the last visit are the ones in use, by destination', () => {
  const { session } = setup('Speakers')
  expect(session.outputDevices).toEqual({ destination: 'Speakers' })
  localStorage.clear()
  expect(setup().session.outputDevices).toEqual({})
  // the one device of the version that had one for all
  localStorage.setItem('wada-wada:output', JSON.stringify({ label: 'Old' }))
  expect(setup().session.outputDevices).toEqual({ destination: 'Old' })
})

test('cancel closes the card that is open, the newest first', () => {
  const { devices } = setup()
  devices.outputs = { node: 'destination', devices: [{ id: 'a', label: 'A' }] }
  devices.midiDevices = { node: 'n', names: [], chosen: '' }
  devices.confirming = { node: 'destination', label: 'A' }
  devices.cancel()
  expect(devices.confirming).toBeUndefined()
  expect(devices.midiDevices).toBeDefined()
  devices.cancel()
  expect(devices.midiDevices).toBeUndefined()
  expect(devices.outputs).toBeDefined()
  devices.cancel()
  expect(devices.outputs).toBeUndefined()
})

test('a device asks for agreement while the default one is in use', async () => {
  const { devices, session } = setup()
  devices.chooseDevice('destination', 'Speakers')
  expect(devices.confirming).toEqual({ node: 'destination', label: 'Speakers' })
  expect(session.setSink).not.toHaveBeenCalled()
})

test('from one device to another needs no new sandbox, and is kept', async () => {
  const { devices, session, workspace } = setup('Speakers')
  devices.chooseDevice('destination', 'Headphones')
  await vi.waitFor(() => expect(session.outputDevices).toEqual({ destination: 'Headphones' }))
  expect(session.setSink).toHaveBeenCalledWith('destination', 'Headphones')
  expect(session.run).not.toHaveBeenCalled()
  expect(JSON.parse(localStorage.getItem('wada-wada:outputs')!)).toEqual({
    destination: 'Headphones',
  })
  expect(workspace.refused).toBe('old')
})

test('a device that is refused says why and stays unused', async () => {
  const { devices, session, workspace } = setup('Speakers')
  session.setSink.mockResolvedValue('no such device')
  await devices.useOutput('destination', 'Gone')
  expect(workspace.refused).toBe('no such device')
  expect(session.outputDevices).toEqual({ destination: 'Speakers' })
})

test('to the default device the sandbox is made again, and the code runs if it played', async () => {
  const { devices, session } = setup('Speakers')
  session.playing = true
  await devices.useOutput('destination', '')
  expect(session.outputDevices).toEqual({})
  expect(session.run).toHaveBeenCalledWith('play()', true)
  expect(localStorage.getItem('wada-wada:outputs')).toBeNull()
})

test('a device confirmed from the default one makes a new sandbox and stays silent when stopped', async () => {
  const { devices, session } = setup()
  devices.chooseDevice('destination', 'Speakers')
  await devices.useOutput('destination', 'Speakers')
  expect(session.outputDevices).toEqual({ destination: 'Speakers' })
  expect(devices.confirming).toBeUndefined()
  expect(session.run).not.toHaveBeenCalled()
})

test('each destination has a device of its own, and the second needs no new sandbox', async () => {
  const { devices, session } = setup('Speakers')
  devices.chooseDevice('destination#2', 'Headphones')
  await vi.waitFor(() =>
    expect(session.outputDevices).toEqual({
      destination: 'Speakers',
      'destination#2': 'Headphones',
    }),
  )
  expect(session.setSink).toHaveBeenCalledWith('destination#2', 'Headphones')
  expect(session.run).not.toHaveBeenCalled()
  // the first goes back to the default one, and the sandbox stays with the second
  await devices.useOutput('destination', '')
  expect(session.outputDevices).toEqual({ 'destination#2': 'Headphones' })
  expect(session.run).not.toHaveBeenCalled()
  expect(JSON.parse(localStorage.getItem('wada-wada:outputs')!)).toEqual({
    'destination#2': 'Headphones',
  })
})

test('a browser with a picker gives the chosen device', async () => {
  const { devices, session } = setup('Speakers')
  stubMedia({
    selectAudioOutput: async () => ({ deviceId: 'x', label: 'Headphones' }),
  } as Partial<MediaDevices>)
  await devices.chooseOutput('destination')
  await vi.waitFor(() => expect(session.outputDevices).toEqual({ destination: 'Headphones' }))
})

test('a browser without a picker lists the devices, asking for the microphone for names', async () => {
  const { devices } = setup()
  let named = false
  const stop = vi.fn()
  stubMedia({
    enumerateDevices: async () => [
      { kind: 'audiooutput', deviceId: 'default', label: named ? 'Default' : '' },
      { kind: 'audioinput', deviceId: 'mic', label: named ? 'Mic' : '' },
      { kind: 'audiooutput', deviceId: 'b', label: named ? 'Buds' : '' },
    ],
    getUserMedia: async () => {
      named = true
      return { getTracks: () => [{ stop }] } as never
    },
  } as never)
  await devices.chooseOutput('destination')
  expect(stop).toHaveBeenCalledOnce()
  expect(devices.outputs).toEqual({
    node: 'destination',
    devices: [
      { id: 'default', label: 'Default' },
      { id: 'b', label: 'Buds' },
    ],
  })
})

test('names that are known need no microphone', async () => {
  const { devices } = setup()
  const getUserMedia = vi.fn()
  stubMedia({
    enumerateDevices: async () => [{ kind: 'audiooutput', deviceId: 'a', label: 'A' }],
    getUserMedia,
  } as never)
  await devices.chooseOutput('destination')
  expect(getUserMedia).not.toHaveBeenCalled()
  expect(devices.outputs).toEqual({ node: 'destination', devices: [{ id: 'a', label: 'A' }] })
})

test('a page that is not secure can not list outputs', async () => {
  const { devices, workspace } = setup()
  stubMedia({})
  await devices.chooseOutput('destination')
  expect(workspace.refused).toMatch(/not secure/)
  expect(devices.outputs).toBeUndefined()
})

test('closing the picker is no error, a refused microphone is told', async () => {
  const { devices, workspace } = setup()
  stubMedia({
    selectAudioOutput: async () => {
      throw denied()
    },
  } as never)
  await devices.chooseOutput('destination')
  expect(workspace.refused).toBe('')

  stubMedia({
    enumerateDevices: async () => [{ kind: 'audiooutput', deviceId: 'a', label: '' }],
    getUserMedia: async () => {
      throw denied()
    },
  } as never)
  await devices.chooseOutput('destination')
  expect(workspace.refused).toBe('allow the microphone to list output devices')
})

test('MIDI devices are listed for a node, with the one it has', async () => {
  const { devices, session } = setup()
  session.graph.nodes = [{ id: 'midi:a', event: { kind: 'midi', device: 'Keys' } }]
  vi.stubGlobal('navigator', {
    requestMIDIAccess: async () => ({
      inputs: new Map([
        ['1', port('Keys')],
        ['2', port('Keys')],
        ['3', port('Pad')],
      ]),
      outputs: new Map([['4', port('Synth')]]),
    }),
  })
  await devices.chooseMidi('midi:a')
  expect(devices.midiDevices).toEqual({ node: 'midi:a', names: ['Keys', 'Pad'], chosen: 'Keys' })
  await devices.chooseMidi('midiout:b')
  expect(devices.midiDevices).toEqual({ node: 'midiout:b', names: ['Synth'], chosen: '' })
})

test('a MIDI that is refused is told, and a choice is applied to the node', async () => {
  const { devices, workspace, apply } = setup()
  vi.stubGlobal('navigator', {
    requestMIDIAccess: async () => {
      throw new Error('')
    },
  })
  await devices.chooseMidi('midi:a')
  expect(workspace.refused).toBe('MIDI is not allowed')
  devices.midiDevices = { node: 'midi:a', names: [], chosen: '' }
  devices.useMidi('midi:a', 'Keys')
  expect(devices.midiDevices).toBeUndefined()
  expect(apply).toHaveBeenCalledWith({
    type: 'setProp',
    node: 'midi:a',
    prop: 'device',
    value: 'Keys',
  })
})

test('a browser with no MIDI says so', async () => {
  const { devices, workspace } = setup()
  vi.stubGlobal('navigator', {})
  await devices.chooseMidi('midi:a')
  expect(workspace.refused).toMatch(/no MIDI/)
})
