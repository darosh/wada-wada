import { expect, test } from 'vite-plus/test'
import { rectData } from '../src/solid.ts'
import type { Shape } from '../src/nodes/shape.ts'
import { svgOf } from '../src/svg.ts'

const shape = (color: string, layer: number, y = 0): Shape => ({
  key: color,
  color,
  layer,
  ...rectData(-0.5, y - 0.5, 1, 1),
})

test('a shape is one path in its colour, with y flipped', () => {
  const svg = svgOf([shape('#888888', 0, 0.25)])
  expect(svg.match(/<path/g)).toHaveLength(1)
  expect(svg).toContain('fill="#888888"')
  // y up in the mesh: its top, 0.75, is -0.75 on the page
  expect(svg).toContain('-0.75')
  expect(svg).not.toMatch(/ 0\.75/)
})

test('shapes come in the order of their layers', () => {
  const svg = svgOf([shape('#111111', 2), shape('#222222', 0), shape('#333333', 1)])
  expect(svg.match(/#\d{6}/g)).toEqual(['#222222', '#333333', '#111111'])
})

test('a shape with a point that is not a number is left out', () => {
  const broken = shape('#999999', 0)
  broken.positions[0] = Number.NaN
  expect(svgOf([broken, shape('#aaaaaa', 0)])).not.toContain('#999999')
})

test('the same shapes make the same text', () => {
  expect(svgOf([shape('#888888', 0)])).toBe(svgOf([shape('#888888', 0)]))
})
