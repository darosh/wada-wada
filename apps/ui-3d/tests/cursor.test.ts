import { expect, test } from 'vite-plus/test'
import { cursorCss, cursorNames } from '../src/cursor.ts'
import { themeOf } from '../src/theme.ts'

test('every cursor is an image with a hotspot and a fallback, in the colours of the theme', () => {
  for (const name of cursorNames) {
    const css = cursorCss(name, themeOf('neon'))
    expect(css).toMatch(/^url\("data:image\/svg\+xml,[^"]+"\) \d+ \d+, [a-z-]+$/)
    expect(cursorCss(name, themeOf('matrix'))).not.toBe(css)
  }
})

test('what cannot be changed has the cursor of that, not the arrow', () => {
  expect(cursorNames).toContain('disabled')
  expect(cursorCss('disabled', themeOf('neon'))).toContain('not-allowed')
})

// what a press on a legend name or on the face of a node says it does
import { cursorFor } from '../src/target-cursor.ts'
import { analyser } from '../src/nodes/analyser.ts'
import { filter } from '../src/nodes/filter.ts'
import { keyboard } from '../src/nodes/keyboard.ts'
import { oscillator } from '../src/nodes/oscillator.ts'
import { output } from '../src/nodes/output.ts'
import { pad } from '../src/nodes/pad.ts'
import { panner } from '../src/nodes/panner.ts'
import { clip } from '../src/nodes/clip.ts'
import { monitor } from '../src/nodes/monitor.ts'

const none = new Set<string>()
const legendOf = (kind: any, values: object, legend: string, off = none) =>
  cursorFor({ legend }, true, { faceOf: () => ({ kind, values, off }) } as any, 'a')

test('the name of a value that a drag changes is dragged, and the one that only a click does is not', () => {
  expect(legendOf(keyboard, { pitch: 48, range: 24 }, 'pitch')).toBe('upDown')
  expect(legendOf(keyboard, { pitch: 48, range: 24 }, 'thru')).toBe('turn')
  expect(legendOf(pad, { pitch: 60 }, 'thru')).toBe('turn')
  expect(legendOf(output, {}, 'device')).toBe('idle')
  expect(legendOf(clip, { state: 'off' }, 'autostart')).toBe('turn')
  // a choice is turned by a click, a drag or not
  const osc = { type: 'sine', frequency: 440, detune: 0 }
  expect(legendOf(oscillator, osc, 'type')).toBe('turn')
  expect(
    legendOf(filter, { type: 'lowpass', frequency: 1000, Q: 1, gain: 0, detune: 0 }, 'type'),
  ).toBe('turn')
  expect(legendOf(monitor, { mode: 'info', log: [] }, 'mode')).toBe('turn')
})

test('a zone that is dragged has the arrows of its axes, a type is turned', () => {
  const osc = { type: 'sine' as const, frequency: 440, detune: 0 }
  expect(oscillator.cursor('type', none)).toBe('turn')
  expect(oscillator.cursor('picture', none)).toBe('across')
  expect(oscillator.drag('type', osc, { x: 90, y: 0 }, none).type).toBe('sine')
  expect(oscillator.click!('type', osc, none)!.type).not.toBe('sine')
  expect(filter.cursor('type', none)).toBe('turn')
  const lowpass = { type: 'lowpass' as const, frequency: 1000, Q: 1, gain: 0, detune: 0 }
  expect(filter.drag('type', lowpass, { x: 90, y: 0 }, none).type).toBe('lowpass')
  // the picture of a panner moves on both axes only while both are free
  expect(panner.cursor('picture', none)).toBe('both')
  expect(panner.cursor('picture', new Set(['positionX']))).toBe('upDown')
  expect(panner.cursor('picture', new Set(['positionZ']))).toBe('across')
  expect(panner.cursor('picture', new Set(['positionX', 'positionZ']))).toBeUndefined()
  expect(analyser.cursor('mode', none)).toBe('turn')
})
