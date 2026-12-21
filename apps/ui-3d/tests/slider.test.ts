import { expect, test } from 'vite-plus/test'
import type { GraphNode } from '@wada-wada/graph'
import { KNOB } from '../src/config.ts'
import { fits } from '../src/connect.ts'
import { widthOf } from '../src/footprint.ts'
import { slider, snap } from '../src/nodes/slider.ts'
import { eventValues } from '../src/scene-values.ts'
import { themeNames, themeOf } from '../src/theme.ts'

const at = { value: 0.5, min: 0, max: 1, step: 0.01 }

test('a value is on the step and in the range', () => {
  expect(snap(0.3333, at)).toBe(0.33)
  expect(snap(7, at)).toBe(1)
  expect(snap(40.4, { min: 24, max: 60, step: 1 })).toBe(40)
  expect(snap(-0.26, { min: -1, max: 1, step: 0.1 })).toBe(-0.3)
})

test('a value outside the range stays until it is dragged', () => {
  expect(slider.anchors({ ...at, value: 3 }).map((a) => a.text)).toContain('value 3')
})

test('its face shows only the number, the name is in the legend', () => {
  expect(slider.say!({ ...at, variable: 'root' })).toBe('0.5')
  const names = slider.anchors!({ ...at, variable: 'root' }).map((a) => a.text)
  expect(names).toContain('root 0.5')
  expect(slider.anchors!({ ...at, to: 'width', param: 'offset' }).map((a) => a.text)).toContain(
    'width offset 0.5',
  )
})

test('a drag to the right raises it', () => {
  expect(slider.drag('value', at, { x: KNOB.bar / 2, y: 0 }, new Set()).value).toBe(1)
  expect(slider.drag('value', at, { x: KNOB.bar, y: 0 }, new Set(['value']))).toBe(at)
})

test('the ends of the range do not cross', () => {
  expect(slider.step('max', at, KNOB.bar).max).toBe(2)
  expect(slider.step('min', at, KNOB.bar * 2)).toBe(at)
})

test('without a value there is no pointer, and nothing to drag', () => {
  const none = { min: 0, max: 1, step: 0.01 }
  const theme = themeOf(themeNames[0]!)
  const look = { theme, palette: theme.palette('Slider'), off: new Set<string>() }
  const keys = slider.shapes(none, { ...look, chosen: false, time: 0 }).map((s) => s.key)
  expect(keys).toContain('track')
  expect(keys).not.toContain('value')
  expect(slider.drag('value', none, { x: 50, y: 0 }, new Set())).toBe(none)
})

test('the whole face of its two cells takes the drag', () => {
  expect(widthOf('Slider')).toBe(2)
  expect(slider.zoneAt({ x: -2.5, y: 0.2 }, false)).toBe('value')
  expect(slider.zoneAt({ x: 0, y: 1.2 }, false)).toBeUndefined()
})

test('its values come from the graph, and the value of a target from what plays', () => {
  const event = {
    kind: 'slider',
    min: 0,
    max: 2,
    step: 0.02,
    to: 'width',
    param: 'offset',
  } as const
  const kept = {
    before: undefined,
    idle: undefined,
    running: false,
    down: undefined,
    heard: undefined,
    target: 1,
  }
  expect(eventValues('Slider', event, kept)).toMatchObject({ value: 1, min: 0, max: 2 })
  expect(eventValues('Slider', { ...event, to: undefined }, kept)).toMatchObject({
    value: undefined,
  })
})

test('a slider goes to a parameter alone, and nothing into it', () => {
  const node = (extra: Partial<GraphNode>): GraphNode =>
    ({
      id: 'n',
      key: 'k',
      type: 'GainNode',
      params: {},
      props: {},
      instances: {},
      ...extra,
    }) as GraphNode
  const from = node({
    id: 's',
    type: 'Slider',
    event: { kind: 'slider', min: 0, max: 1, step: 0.01 },
  })
  const gain = node({ id: 'g' })
  expect(fits(from, gain, 'param')).toBe(true)
  expect(fits(from, gain, 'in')).toBe(false)
  expect(fits(gain, from, 'in')).toBe(false)
})
