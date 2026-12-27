// The transports that the code makes are in `live()`, and the app plays, stops and sets the tempo of them.
import { afterEach, expect, test, vi } from 'vite-plus/test'
import { fromClick } from './click.ts'
import { createSandbox, type Sandbox } from '../../src/index.ts'

let sandbox: Sandbox | undefined
afterEach(() => sandbox?.dispose())

const CODE = `
import { createTransport } from '@wada-wada/transport'
const ctx = new AudioContext()
/** @transport */
const song = createTransport(ctx, { bpm: 96, signature: [3, 4] })
/** @transport */
const other = createTransport(ctx, { bpm: 60 })
`

const start = () => fromClick(() => (sandbox = createSandbox(CODE)).run())

test('each transport is live, in the order of the code, stopped at 1:1 until it is played', async () => {
  await start()
  const { transports } = await sandbox!.live()
  expect(transports).toEqual([
    { id: 0, playing: false, bpm: 96, signature: [3, 4], bar: 1, beatInBar: 1 },
    { id: 1, playing: false, bpm: 60, signature: [4, 4], bar: 1, beatInBar: 1 },
  ])
})

test('play, stop and tempo drive one transport and not the other', async () => {
  await start()
  await sandbox!.transport(0, 'tempo', 240)
  await sandbox!.transport(0, 'play')
  const [first, second] = (await sandbox!.live()).transports
  expect(first).toMatchObject({ playing: true, bpm: 240 })
  expect(second).toMatchObject({ playing: false, bpm: 60 })
  // it rolls: the position moves on
  await vi.waitFor(async () =>
    expect(
      (await sandbox!.live()).transports[0]!.beatInBar > 1 ||
        (await sandbox!.live()).transports[0]!.bar > 1,
    ).toBe(true),
  )
  await sandbox!.transport(0, 'stop')
  expect((await sandbox!.live()).transports[0]!.playing).toBe(false)
})

test('a run again begins with none of the old ones', async () => {
  await start()
  await sandbox!.transport(0, 'play')
  // a sandbox that follows reuses the frame, which is reset
  sandbox!.dispose()
  await start()
  const { transports } = await sandbox!.live()
  expect(transports.map((t) => [t.id, t.playing])).toEqual([
    [0, false],
    [1, false],
  ])
})
