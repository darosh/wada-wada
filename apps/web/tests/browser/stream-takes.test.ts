import type { RecordAction, RecordReply } from '@wada-wada/sandbox'
import { expect, test, vi } from 'vite-plus/test'
import { StreamTakes } from '../../src/stream-takes.svelte.ts'

const block = () => new Float32Array(4096).fill(0.5)

/** A source that hears one block at each drain, until it is stopped. */
function source(reply: Partial<RecordReply> = {}) {
  const calls: RecordAction[] = []
  return {
    calls,
    name: () => 'my patch.js',
    streamRecord: async (_node: string, action: RecordAction): Promise<RecordReply> => {
      calls.push(action)
      return { rate: 48000, chunks: action === 'start' ? [] : [block()], ended: false, ...reply }
    },
  }
}

test('a take of a stream out counts its seconds, and stopping saves a FLAC with what it heard', async () => {
  const said: string[] = []
  const takes = new StreamTakes(source(), (text) => said.push(text))
  await takes.set('out', true)
  expect(takes.has('out')).toBe(true)
  expect(takes.seconds.out).toBe(0)
  await vi.waitFor(() => expect(takes.has('out')).toBe(true))
  await takes.set('out', false)
  expect(takes.has('out')).toBe(false)
  expect(takes.seconds).toEqual({})
  expect(said).toHaveLength(1)
  expect(said[0]).toMatch(/^saved my-patch-.*\.flac$/)
  takes.destroy()
})

test('a take that the frame refuses is not started, and says why', async () => {
  const said: string[] = []
  const takes = new StreamTakes(source({ error: 'no stream out is there' }), (t) => said.push(t))
  await takes.set('out', true)
  expect(takes.has('out')).toBe(false)
  expect(said).toEqual(['no stream out is there'])
})

test('a take ends and is saved when the code runs again', async () => {
  const said: string[] = []
  const found = source()
  const takes = new StreamTakes(found, (text) => said.push(text))
  await takes.set('out', true)
  // the next answer says that the stream out is gone
  found.streamRecord = async (_, action) => ({
    rate: 48000,
    chunks: action === 'drain' ? [block()] : [],
    ended: action !== 'start',
  })
  await vi.waitFor(() => expect(said).toHaveLength(1))
  expect(said[0]).toMatch(/^saved /)
  expect(takes.has('out')).toBe(false)
  takes.destroy()
})

test('a take with nothing heard saves no file', async () => {
  const said: string[] = []
  const takes = new StreamTakes(source({ chunks: [] }), (text) => said.push(text))
  await takes.set('out', true)
  await takes.set('out', false)
  expect(said).toEqual(['nothing was recorded'])
})
