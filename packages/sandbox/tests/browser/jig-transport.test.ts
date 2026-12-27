// A Jig that follows a transport (JigBeatGen, which uses the host transport and plays nothing while it is stopped), and two
// transports that are not one: what follows each is told its own.
import { expect, test, vi } from 'vite-plus/test'
import { createTransport } from '../../../transport/src/index.ts'
import { loadJig } from '../../../plugins/src/jig.ts'
import { fromClick } from './click.ts'

const ESSENTIALS = 'https://strandz.it/jig-essentials/plugins/'

test('a generator plays when its transport plays and is quiet when it is stopped (JigBeatGen)', async () => {
  const context = new AudioContext()
  const transport = createTransport(context, { bpm: 240 })
  const beat = await loadJig(context, `${ESSENTIALS}jigbeatgen/`, { transport })
  const other = createTransport(context, { bpm: 240 })
  const idle = await loadJig(context, `${ESSENTIALS}jigbeatgen/`, { transport: other })
  const heard: number[][] = []
  const onIdle: number[][] = []
  beat.onMidi((event) => heard.push([...event.bytes]))
  idle.onMidi((event) => onIdle.push([...event.bytes]))
  await fromClick(() => context.resume())
  await vi.waitFor(() => expect(context.state).toBe('running'), { timeout: 5000 })
  // nothing is played while the transports are stopped
  await new Promise((resolve) => setTimeout(resolve, 800))
  expect(heard).toEqual([])
  transport.play()
  await vi.waitFor(() => expect(heard.some((b) => (b[0]! & 0xf0) === 0x90)).toBe(true), {
    timeout: 15_000,
  })
  // the other transport was not started, and its plugin is quiet still
  expect(onIdle).toEqual([])
  transport.stop()
  await new Promise((resolve) => setTimeout(resolve, 300))
  const count = heard.length
  await new Promise((resolve) => setTimeout(resolve, 800))
  expect(heard.length).toBe(count)
  // every note that was on is off
  const on = new Set<number>()
  for (const b of heard) {
    if ((b[0]! & 0xf0) === 0x90 && b[2]! > 0) on.add(b[1]!)
    else if ((b[0]! & 0xf0) === 0x80 || (b[0]! & 0xf0) === 0x90) on.delete(b[1]!)
  }
  expect([...on]).toEqual([])
  await context.close()
}, 60_000)
