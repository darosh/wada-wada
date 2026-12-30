import { describe, expect, it } from 'vite-plus/test'
import { diagnose, type FrameInfo } from '../../src/diagnose.ts'

const steady = (n: number, gap = 1000 / 30): FrameInfo[] =>
  Array.from({ length: n }, (_, i) => ({ at: 100 + i * gap, gap, work: 4, scene: i * gap }))

describe('diagnose', () => {
  it('reads steady frames as steady', () => {
    const d = diagnose(steady(31), 1000 / 30)
    expect(d.fps).toBeCloseTo(30, 5)
    expect(d.late).toBe(0)
    expect(d.gap.deviation).toBeCloseTo(0, 5)
    expect(d.work.max).toBe(4)
  })

  it('counts a frame that came a gap late', () => {
    const frames = steady(10)
    frames[5] = { ...frames[5]!, gap: 60 }
    const d = diagnose(frames, 1000 / 30)
    expect(d.late).toBe(1)
    expect(d.gap.max).toBe(60)
  })

  it('has numbers for no frames and for one', () => {
    expect(diagnose([], 33).fps).toBe(0)
    expect(diagnose(steady(1), 33).seconds).toBe(0)
  })
})
