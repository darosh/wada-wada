import { expect, test } from 'vite-plus/test'
import {
  barsToMini,
  optimizeClip,
  quantize,
  WORK_UNITS,
  type BarClip,
  type Note,
} from '../src/index.ts'
import { expandMini } from './support/oracle.ts'
import { rng } from './support/rng.ts'

const BAR = 96

/** Bars of three patterns in a row, as a 4/4 clip. Times are exact on a 16th grid. */
function song(bars: number, jitter = 0, ghosts = 0, seed = 3): BarClip {
  const r = rng(seed)
  const patterns: Note[][] = [
    [
      { on: 0, dur: 12, p: 'c4' },
      { on: 24, dur: 12, p: 'e4' },
      { on: 48, dur: 24, p: 'g4' },
    ],
    [
      { on: 0, dur: 24, p: 'a3' },
      { on: 36, dur: 12, p: 'c4' },
      { on: 60, dur: 12, p: 'd4' },
    ],
    [
      { on: 12, dur: 12, p: 'f4' },
      { on: 48, dur: 12, p: 'a4' },
    ],
  ]
  const notes: Note[] = []
  for (let b = 0; b < bars; b++) {
    for (const n of patterns[Math.floor(b / 4) % 3]!) {
      notes.push({
        ...n,
        on: Math.max(0, b * BAR + n.on + Math.round((r() * 2 - 1) * jitter)),
      })
    }
    for (let k = 0; k < ghosts; k++)
      notes.push({ on: b * BAR + Math.floor(r() * BAR), dur: 2, p: ['b3', 'g3', 'd5'][k % 3]! })
  }
  return { name: 'song', channel: 0, notes, bars }
}

const onsets = (pattern: string, bars: number) =>
  expandMini(pattern, bars).map((o) => `${Math.round(o.at * BAR)}:${o.word}`)

test('clean bars come back exactly: fidelity 1, no vote', async () => {
  const clip = song(32)
  const result = await optimizeClip(clip, 4, { fidelity: 0.95 })
  expect(result.fidelity).toBe(1)
  expect(result.tau).toBe(0)
  expect(onsets(result.pattern, 32).toSorted()).toEqual(
    clip.notes.map((n) => `${n.on}:${n.p}`).toSorted(),
  )
})

test('human noise: shorter than the exact result, and above the floor', async () => {
  const clip = song(32, 4, 1)
  const exact = barsToMini(quantize(clip.notes, 32, BAR, 16, true), 16)
  const result = await optimizeClip(clip, 4, { fidelity: 0.9 })
  expect(result.pattern.length).toBeLessThan(exact.length / 2)
  expect(result.fidelity).toBeGreaterThanOrEqual(0.9)
  // it still expands to something that plays
  expect(onsets(result.pattern, 32).length).toBeGreaterThan(50)
})

test('a floor that cannot be reached still gives the best result, never an error', async () => {
  const clip = song(16, 4, 2)
  const result = await optimizeClip(clip, 4, { fidelity: 1 })
  expect(result.fidelity).toBeLessThan(1)
  expect(result.pattern.length).toBeGreaterThan(0)
})

test('step is called once for every grid and threshold', async () => {
  let calls = 0
  await optimizeClip(song(8), 4, { fidelity: 0.95 }, () => {
    calls++
  })
  expect(calls).toBe(WORK_UNITS)
})

test('a step that throws stops the work', async () => {
  await expect(
    optimizeClip(song(8), 4, { fidelity: 0.95 }, () => {
      throw new Error('stop')
    }),
  ).rejects.toThrow('stop')
})

test('3/4 and 6/8 are bars of three quarters', async () => {
  const notes: Note[] = []
  for (let b = 0; b < 8; b++) {
    notes.push({ on: b * 72, dur: 24, p: 'c4' }, { on: b * 72 + 24, dur: 24, p: 'e4' })
  }
  const result = await optimizeClip({ name: 'waltz', channel: 0, notes, bars: 8 }, 3, {
    fidelity: 0.95,
  })
  expect(result.fidelity).toBe(1)
  expect(onsets(result.pattern, 8).length).toBe(16)
})

test('a very long clip falls back to the greedy search for bars', async () => {
  const result = await optimizeClip(song(401), 4, { fidelity: 0.95 })
  expect(result.search).toBe('greedy')
  expect((await optimizeClip(song(8), 4, { fidelity: 0.95 })).search).toBe('exact')
})
