import { expect, test } from 'vite-plus/test'
import { informs } from '../src/nodes/info.ts'

const read = () => ({ n: 1 })

test('a picture that only tells has nothing to change', () => {
  const kind = informs<{ n: number }>({ read, shapes: () => [], anchors: () => [], moves: true })
  const from = { n: 5 }
  const off = new Set<string>()
  expect(kind.info).toBe(true)
  expect(kind.moves).toBe(true)
  expect(kind.read({} as never)).toEqual({ n: 1 })
  expect(kind.params).toEqual([])
  expect(kind.props).toEqual([])
  expect(kind.zoneAt({ x: 0, y: 0 }, true)).toBeUndefined()
  expect(kind.cursor('zone', off)).toBeUndefined()
  expect(kind.step('n', from, 4)).toBe(from)
  expect(kind.drag('zone', from, { x: 3, y: 3 }, off)).toBe(from)
})
