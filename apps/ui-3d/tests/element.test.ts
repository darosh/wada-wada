import type { MediaInfo } from '@wada-wada/graph'
import { describe, expect, it } from 'vite-plus/test'
import { element } from '../src/nodes/element.ts'

const media: MediaInfo = {
  state: 'paused',
  position: 10,
  duration: 100,
  playbackRate: 1,
  loop: false,
  name: 'a.mp3',
}
const none = new Set<string>()

describe('element', () => {
  it('takes the sign as the play button', () => {
    expect(element.zoneAt({ x: 0, y: 0 }, false)).toBe('button')
  })

  it('scrubs the position by a drag across its arc, up to the end', () => {
    expect(element.step('position', media, 20).position).toBe(20)
    expect(element.step('position', media, 10_000).position).toBe(100)
    expect(element.step('position', media, -10_000).position).toBe(0)
  })

  it('has no position to scrub for a stream', () => {
    const stream = { ...media, duration: 0, name: 'stream' }
    expect(element.unused?.(stream)).toContain('position')
    expect(element.step('position', stream, 50)).toBe(stream)
  })

  it('doubles the rate for each 100 pixels, within its range', () => {
    expect(element.step('rate', media, 100).playbackRate).toBe(2)
    expect(element.step('rate', media, 10_000).playbackRate).toBe(4)
    expect(element.step('rate', media, -10_000).playbackRate).toBe(0.25)
  })

  it('toggles loop by a click and names what is set on the element, not the code', () => {
    expect(element.click?.('loop', media, none)?.loop).toBe(true)
    expect(element.click?.('state', media, none)?.state).toBe('playing')
    expect(element.click?.('button', { ...media, state: 'playing' }, none)?.state).toBe('paused')
    expect(element.click?.('source', media, none)).toBeUndefined()
    expect(element.cursor('button', none)).toBe('play')
    expect(element.cursor('loop', none)).toBe('turn')
    expect(element.live).toEqual(['state', 'position', 'playbackRate', 'loop'])
    expect(element.params).toEqual([])
    expect(element.props).toEqual([])
  })
})
