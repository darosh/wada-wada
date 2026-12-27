// The MIDI that a Jig sends (`jig:MidiOut`), from the real JigMelGen, and the state of a Jig, from the real JigString.
import { expect, test, vi } from 'vite-plus/test'
import { loadJig } from '../../../plugins/src/jig.ts'
import { fromClick } from './click.ts'

const ESSENTIALS = 'https://strandz.it/jig-essentials/plugins/'

test('a melody generator sends notes, which another plugin plays (JigMelGen to JigString)', async () => {
  const context = new AudioContext()
  const melody = await loadJig(context, `${ESSENTIALS}jigmelgen/`, { tempo: 240 })
  const strings = await loadJig(context, `${ESSENTIALS}jigstring/`)
  strings.connect(context.destination)
  const heard: number[][] = []
  const stop = melody.onMidi((event) => heard.push([...event.bytes]))
  const sent: { time: number; bytes: number[] }[] = []
  const send = strings.send.bind(strings)
  strings.send = (bytes, time) => {
    sent.push({ time: time!, bytes: Array.from(bytes) })
    send(bytes, time)
  }
  const end = melody.connectMidi(strings, { delay: 0.05 })
  await fromClick(() => context.resume())
  await vi.waitFor(() => expect(context.state, 'the context runs').toBe('running'), {
    timeout: 5000,
  })
  await vi.waitFor(() => expect(heard.length).toBeGreaterThan(3), { timeout: 15_000 })
  // note on and note off, of a note of the melody
  expect(heard.some((b) => (b[0]! & 0xf0) === 0x90 && b[2]! > 0)).toBe(true)
  expect(heard.every((b) => b.length >= 1 && b[0]! >= 0x80)).toBe(true)
  // the other plugin is sent the same, later by the delay, at a time that has not passed
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(3))
  expect(sent[0]!.bytes).toEqual(heard[0])
  stop()
  end()
  const count = sent.length
  await new Promise((resolve) => setTimeout(resolve, 600))
  expect(sent.length - count).toBeLessThanOrEqual(1)
  await context.close()
}, 40_000)

test('the state of a Jig is written as data and starts the next one (JigString: its parameters and what the processor keeps)', async () => {
  const context = new AudioContext()
  const first = await loadJig(context, `${ESSENTIALS}jigstring/`)
  const port = first.profile.ports.find((p) => p.type === 'float')!
  const middle = (port.min + port.max) / 2 + (port.max - port.min) / 7
  first.parameters.get(port.symbol)!.value = middle
  const state = await first.getState()
  expect(state.values![port.symbol]).toBeCloseTo(middle, 2)
  // what a document can hold
  const written = JSON.parse(JSON.stringify(state))
  expect(written).toEqual(state)
  const second = await loadJig(context, `${ESSENTIALS}jigstring/`, { state: written })
  expect(second.parameters.get(port.symbol)!.value).toBeCloseTo(middle, 2)
  // a plugin that says it keeps no state is not asked
  const delay = await loadJig(context, `${ESSENTIALS}jigdelay/`)
  expect(delay.profile.stateless).toBe(true)
  const started = performance.now()
  expect(Object.keys(await delay.getState())).toEqual(['values'])
  expect(performance.now() - started).toBeLessThan(500)
  await context.close()
}, 40_000)
