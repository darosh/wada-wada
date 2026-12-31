import type { NodeLive } from '@wada-wada/graph'
import { describe, expect, it } from 'vite-plus/test'
import { categoryOf } from '../src/category.ts'
import { kinds } from '../src/nodes/index.ts'
import { recorder } from '../src/nodes/recorder.ts'
import { themeOf } from '../src/theme.ts'

const look = {
  theme: themeOf('neon'),
  palette: themeOf('neon').palette('Recorder'),
  off: new Set<string>(),
  chosen: true,
  time: 0,
}
const none = new Set<string>()
const idle = recorder.read({ recorder: { open: [] } } as unknown as NodeLive)!
const taking = recorder.read({ recorder: { open: ['kick'] } } as unknown as NodeLive)!

describe('recorder', () => {
  it('is the kind of the type that the frame reports for a recorder of the code, among the destinations', () => {
    expect(kinds.Recorder).toBe(recorder)
    expect(categoryOf('Recorder')).toBe('destination')
    expect(recorder.read({} as NodeLive)).toBeUndefined()
  })

  it('is an outline circle while no take is on, and a full one while a take is on', () => {
    const ring = recorder.shapes(idle, look)
    const full = recorder.shapes(taking, look)
    expect(ring.length).toBeGreaterThan(0)
    expect(full.length).toBe(ring.length + 1)
    expect(full.map((s) => s.key)).toContain('on')
    expect(ring.map((s) => s.key)).not.toContain('on')
  })

  it('records by a click on the sign, which is of the run and not of the code', () => {
    expect(idle.recording).toBe(false)
    expect(taking.recording).toBe(true)
    expect(recorder.zoneAt({ x: 0, y: 0 }, false)).toBe('button')
    expect(recorder.click?.('button', idle, none)?.recording).toBe(true)
    expect(recorder.click?.('button', taking, none)?.recording).toBe(false)
    expect(recorder.live).toEqual(['recording'])
    expect(recorder.props).toEqual([])
  })
})
