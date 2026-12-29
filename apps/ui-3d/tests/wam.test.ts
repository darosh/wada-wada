import type { NodeLive } from '@wada-wada/graph'
import { expect, test } from 'vite-plus/test'
import { composite } from '../src/nodes/composite.ts'
import { kindOf, kinds } from '../src/nodes/index.ts'
import { jig, wam } from '../src/nodes/wam.ts'
import { sunOf } from '../src/nodes/icons.ts'
import { ICON } from '../src/config.ts'
import { themeOf } from '../src/theme.ts'

const WAM = { bases: ['AbuelaNode', 'WamNode', 'AudioWorkletNode'] }
const theme = themeOf('neon')
const look = (time: number) => ({
  theme,
  palette: theme.palette('AudioWorkletNode'),
  off: new Set<string>(),
  chosen: false,
  time,
})
const live = {
  created: 1,
  started: 0,
  ended: 0,
  params: { gain: { value: 0.5, default: 0.5, min: 0, max: 1 } },
  settings: {},
} as unknown as NodeLive

test('a module is a wam, also when it is made of nodes, and also when it is no WamNode', () => {
  expect(kindOf('AbuelaNode', WAM)).toBe(wam)
  expect(kindOf('AbuelaNode', { ...WAM, members: ['a'] })).toBe(wam)
  // a node that does what a module does: the native nodes of PingPongDelay are inside it
  expect(
    kindOf('PingPongDelayNode', {
      wam: true,
      members: ['a'],
      bases: ['PingPongDelayNode', 'GainNode'],
    }),
  ).toBe(wam)
  // another class with nodes inside is a composite still
  expect(kindOf('Tremolo', { members: ['a'], bases: ['Tremolo', 'GainNode'] })).toBe(composite)
  expect(kindOf('Tremolo', { bases: ['Tremolo', 'AudioWorkletNode'] })).toBe(kinds.AudioWorkletNode)
})

test('its parameters are shown as those of a worklet are', () => {
  const values = wam.read(live)!
  expect(values.gain).toBe(0.5)
  expect(wam.anchors(values).map((a) => a.param)).toEqual(['gain'])
})

const reach = (pulse: number) =>
  Math.max(...sunOf(0, pulse)[1]!.positions.map((x, i) => (i % 3 === 0 ? x : 0)))

test('the sign is a circle and rays, whose reach is from half to all of the most', () => {
  expect(sunOf(0, 0)).toHaveLength(13)
  expect(reach(0)).toBeLessThan(reach(1))
  expect(reach(1)).toBeCloseTo(0.3 + 1.5 * ICON.stroke + ICON.ray.max + ICON.stroke / 2, 1)
})

test('a module has nine rays, and a jig, which is taken for one, twelve', () => {
  expect(wam.shapes(wam.read(live)!, look(0))).toHaveLength(10)
  expect(jig.shapes(jig.read(live)!, look(0))).toHaveLength(13)
  expect(kindOf('JigNode', { bases: ['AudioWorkletNode'] })).toBe(jig)
})

const at = (time: number) => JSON.stringify(wam.shapes(wam.read(live)!, look(time)))

test('the rays move with time', () => {
  expect(at(0)).not.toBe(at(0.7))
})
