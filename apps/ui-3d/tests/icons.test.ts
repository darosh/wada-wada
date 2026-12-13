import { expect, test } from 'vite-plus/test'
import { iconOf } from '../src/nodes/icons.ts'
import { themeOf } from '../src/theme.ts'

const theme = themeOf('neon')

test('icons stay on the disc, and other types have none', () => {
  for (const type of ['AudioDestinationNode', 'Instrument', 'Clip', 'AudioBufferSourceNode']) {
    const shapes = iconOf(type, theme)!
    expect(shapes.length, type).toBeGreaterThan(0)
    expect(new Set(shapes.map((s) => s.key)).size, type).toBe(shapes.length)
    for (const { positions } of shapes)
      for (let i = 0; i < positions.length; i += 3)
        expect(Math.hypot(positions[i]!, positions[i + 1]!), type).toBeLessThan(0.75)
  }
  expect(iconOf('DelayNode', theme)).toBeUndefined()
})
