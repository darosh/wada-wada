// The HUD goes to sleep when nothing is done for 4 seconds, unless a scenario pins it.
import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { HudWake } from '../../src/hud-wake.svelte.ts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

test('it sleeps 4 seconds after the last thing that was done, and wakes with the next', () => {
  const hud = new HudWake()
  hud.wake()
  vi.advanceTimersByTime(3900)
  expect(hud.awake).toBe(true)
  vi.advanceTimersByTime(200)
  expect(hud.awake).toBe(false)
  hud.wake()
  expect(hud.awake).toBe(true)
})

test('a pinned HUD is not affected by the timeout, nor by what is done, nor by hush', () => {
  const hud = new HudWake()
  hud.pinTo(true)
  hud.wake()
  vi.advanceTimersByTime(10_000)
  expect(hud.awake).toBe(true)
  hud.hush()
  expect(hud.awake).toBe(true)
  hud.pinTo(false)
  expect(hud.awake).toBe(false)
  hud.wake()
  vi.advanceTimersByTime(100)
  expect(hud.awake).toBe(false)
})

test('letting it go brings the timeout back', () => {
  const hud = new HudWake()
  hud.pinTo(true)
  hud.pinTo(undefined)
  hud.wake()
  expect(hud.awake).toBe(true)
  vi.advanceTimersByTime(4100)
  expect(hud.awake).toBe(false)
})
