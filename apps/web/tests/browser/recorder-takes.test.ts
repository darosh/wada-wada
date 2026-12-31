import { expect, test } from 'vite-plus/test'
import { RecorderTakes } from '../../src/recorder-takes.ts'

const take = (name: string, frames = 4096) => ({
  name,
  rate: 48000,
  frames,
  blocks: frames ? [new Float32Array(frames * 2).fill(0.25)] : [],
})

test('a take is saved as a FLAC with the patch and the take in its name, and says so', () => {
  const said: string[] = []
  new RecorderTakes(
    () => 'my patch.js',
    (t) => said.push(t),
  ).add(take('kick'))
  expect(said).toHaveLength(1)
  expect(said[0]).toMatch(/^saved my-patch-kick-.*\.flac$/)
})

test('takes of one name in the same second are kept apart', () => {
  const said: string[] = []
  const takes = new RecorderTakes(
    () => 'p.js',
    (t) => said.push(t),
  )
  takes.add(take('a'))
  takes.add(take('a'))
  takes.add(take('a'))
  expect(said[0]).toMatch(/^saved p-a-\d/)
  expect(said[1]).toMatch(/^saved p-a-2-\d/)
  expect(said[2]).toMatch(/^saved p-a-3-\d/)
})

test('a take with no frames saves no file and says that it was empty', () => {
  const said: string[] = []
  new RecorderTakes(
    () => 'p.js',
    (t) => said.push(t),
  ).add(take('none', 0))
  expect(said).toEqual(['empty take "none"'])
})
