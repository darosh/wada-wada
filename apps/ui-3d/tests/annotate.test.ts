import { expect, test } from 'vite-plus/test'
import { annotate } from '../src/annotate.ts'
import { LEGEND } from '../src/config.ts'

const center = { x: 300, y: 300 }
/** Dots in radii from the centre, with their slots. */
const dots = [
  { param: 'type', x: -0.1, y: -0.8, slot: { side: 'left', level: -1.4 } },
  { param: 'frequency', x: -0.2, y: 0.1, slot: { side: 'left', level: 1.3 } },
  { param: 'detune', x: 0.1, y: -1.4, slot: { side: 'right', level: -1.9 } },
  { param: 'gain', x: 0.5, y: -0.4, slot: { side: 'right', level: -0.9 } },
  { param: 'Q', x: 0.3, y: 0.7, slot: { side: 'right', level: 1.4 } },
] as const

const placed = (radius: number, moved = 1) =>
  annotate(
    dots.map(({ param, x, y, slot }) => ({
      param,
      text: param,
      slot,
      disabled: false,
      x: center.x + x * radius * moved,
      y: center.y + y * radius,
    })),
    center,
    radius,
  )

test('each name has its own place, wherever its dot is', () => {
  const ends = (list: ReturnType<typeof placed>) => list.map(({ end, align }) => ({ end, align }))
  // every dot on the other side of the node
  expect(ends(placed(100, -1))).toEqual(ends(placed(100)))
  expect(placed(100).map((a) => a.align)).toEqual(['left', 'left', 'right', 'right', 'right'])
  expect(placed(100).map((a) => a.text)).toEqual(dots.map((d) => d.param))
})

test('leader lines are not flatter than the least angle', () => {
  for (const moved of [1, -1, 0])
    for (const { from, elbow } of placed(100, moved)) {
      const angle = Math.atan2(Math.abs(elbow.y - from.y), Math.abs(elbow.x - from.x))
      expect((angle * 180) / Math.PI).toBeGreaterThanOrEqual(LEGEND.angle - 0.1)
    }
})

test('the names shrink towards the node with it, but stay apart', () => {
  const height = (radius: number) => placed(radius)[4]!.end.y - center.y
  expect(height(200)).toBeCloseTo(2 * height(100))
  const small = placed(5)
  for (const align of ['left', 'right'] as const) {
    const column = small.filter((a) => a.align === align)
    for (const [i, { end }] of column.entries())
      if (i) expect(end.y - column[i - 1]!.end.y).toBeGreaterThanOrEqual(LEGEND.apart)
  }
})

test('what is off keeps its text and is flagged disabled', () => {
  const [left, right] = annotate(
    [
      { param: 'a', text: 'a', x: 300, y: 300, disabled: true, slot: { side: 'left', level: 1 } },
      { param: 'b', text: 'b', x: 300, y: 300, disabled: true, slot: { side: 'right', level: 1 } },
    ],
    center,
    100,
  )
  expect([left!.text, right!.text]).toEqual(['a', 'b'])
  expect([left!.disabled, right!.disabled]).toEqual([true, true])
})
