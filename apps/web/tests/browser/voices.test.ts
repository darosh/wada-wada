import { expect, test, vi } from 'vite-plus/test'
import { createVoices } from '../../src/voices.ts'

test('a key let go before its voice is there is still released', async () => {
  let arrive!: (voice: number) => void
  const play = vi.fn(() => new Promise<number | undefined>((done) => (arrive = done)))
  const release = vi.fn()
  const voices = createVoices(play, release)
  voices.down('a', ['playPiano'], 60)
  // held: it does not start again
  voices.down('a', ['playPiano'], 60)
  expect(play).toHaveBeenCalledExactlyOnceWith('playPiano', 60, 0.8)
  voices.up('a')
  arrive(7)
  await vi.waitFor(() => expect(release).toHaveBeenCalledExactlyOnceWith(7))
})

test('all held are let go together, and a one-shot has nothing to release', async () => {
  const play = vi.fn((name: string) => Promise.resolve(name === 'hit' ? undefined : 1))
  const release = vi.fn()
  const voices = createVoices(play, release)
  voices.down('a', ['hit', 'pad'], 60)
  voices.down('b', ['pad'], 62)
  voices.all()
  await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(2))
  voices.up('a')
  expect(release).toHaveBeenCalledTimes(2)
})

test('a keyboard with no instrument plays nothing', () => {
  const play = vi.fn()
  const voices = createVoices(play, vi.fn())
  voices.down('a', [], 60)
  voices.up('a')
  expect(play).not.toHaveBeenCalled()
})
