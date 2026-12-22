// The MIDI outputs of the computer, and the names of devices.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { createMidiOutput, deviceNames, hasMidi } from '../../src/midi.ts'

afterEach(() => vi.unstubAllGlobals())

const withMidi = (access?: unknown) =>
  vi.stubGlobal('navigator', {
    requestMIDIAccess: access
      ? async () => access
      : async () => {
          throw new Error('refused')
        },
  })

test('a device is named once, and a port with no name is left out', () => {
  const ports = new Map([
    ['1', { name: 'Keys' }],
    ['2', { name: 'Keys' }],
    ['3', {}],
    ['4', { name: 'Pad' }],
  ])
  expect(deviceNames(ports as never)).toEqual(['Keys', 'Pad'])
})

test('a browser without requestMIDIAccess has no MIDI', () => {
  vi.stubGlobal('navigator', {})
  expect(hasMidi()).toBe(false)
  withMidi()
  expect(hasMidi()).toBe(true)
})

test('a message goes to the devices of the name, or to all with none', async () => {
  const keys = { name: 'Keys', send: vi.fn() }
  const synth = { name: 'Synth', send: vi.fn() }
  const request = vi.fn(async () => ({
    outputs: new Map([
      ['1', keys],
      ['2', synth],
    ]),
  }))
  vi.stubGlobal('navigator', { requestMIDIAccess: request })
  const out = createMidiOutput()
  await out.send('Keys', [0x90, 60, 100])
  expect(keys.send).toHaveBeenCalledWith([0x90, 60, 100])
  expect(synth.send).not.toHaveBeenCalled()
  await out.send('', [0x80, 60, 0])
  expect(synth.send).toHaveBeenCalledWith([0x80, 60, 0])
  // the access is asked for once
  expect(request).toHaveBeenCalledOnce()
})

test('a refused access or no MIDI sends nothing and is no error', async () => {
  withMidi()
  await expect(createMidiOutput().send('', [1])).resolves.toBeUndefined()
  vi.stubGlobal('navigator', {})
  await expect(createMidiOutput().send('', [1])).resolves.toBeUndefined()
})
