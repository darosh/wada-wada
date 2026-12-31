import type { NodeLive } from '@wada-wada/graph'
import { expect, test, vi } from 'vite-plus/test'
import { liveProp, type Recording } from '../../src/recording.svelte.ts'
import type { Session } from '../../src/session.svelte.ts'

function fake(live: Partial<NodeLive>, why?: string) {
  const recorderTake = vi.fn(async () => why)
  const session = { live: { rec: live }, recorderTake } as unknown as Session
  const streams = { set: vi.fn() }
  const recording = { streams, say: vi.fn() } as unknown as Recording & {
    streams: typeof streams
    say: ReturnType<typeof vi.fn>
  }
  return { session, recording, streams, recorderTake }
}

test('the recording property of a recorder starts a take, and its removal ends the ones that are on', () => {
  const { session, recording, streams, recorderTake } = fake({ recorder: { open: [] } })
  expect(liveProp(session, recording, 'rec', 'recording', true)).toBe(true)
  expect(liveProp(session, recording, 'rec', 'recording', false)).toBe(true)
  expect(recorderTake).toHaveBeenNthCalledWith(1, 'rec', 'start')
  expect(recorderTake).toHaveBeenNthCalledWith(2, 'rec', 'stop')
  expect(streams.set).not.toHaveBeenCalled()
})

test('why a take did not start or end is said', async () => {
  const { session, recording } = fake({ recorder: { open: [] } }, 'no take is on')
  liveProp(session, recording, 'rec', 'recording', false)
  await vi.waitFor(() => expect(recording.say).toHaveBeenCalledWith('no take is on'))
})

test('a stream out still goes to its own takes', () => {
  const { session, recording, streams, recorderTake } = fake({
    streamOut: { sampleRate: 48000, channels: 2, tracks: 1, live: true },
  })
  expect(liveProp(session, recording, 'rec', 'recording', true)).toBe(true)
  expect(streams.set).toHaveBeenCalledWith('rec', true)
  expect(recorderTake).not.toHaveBeenCalled()
})
