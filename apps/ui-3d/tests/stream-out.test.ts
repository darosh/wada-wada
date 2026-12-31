import type { NodeLive, StreamOutInfo } from '@wada-wada/graph'
import { describe, expect, it } from 'vite-plus/test'
import { streamOut } from '../src/nodes/stream-out.ts'

const info: StreamOutInfo = { sampleRate: 48000, channels: 2, tracks: 1, live: true }
const none = new Set<string>()
const values = streamOut.read({ streamOut: info } as NodeLive)!

describe('stream out', () => {
  it('has the channels of the stream as the property that the code sets', () => {
    expect(values.channelCount).toBe(2)
    expect(streamOut.props).toEqual(['channelCount'])
    expect(streamOut.read({} as NodeLive)).toBeUndefined()
  })

  it('steps the channels by a drag, within 1 and 32', () => {
    expect(streamOut.step('channelCount', values, 10_000).channelCount).toBe(32)
    expect(streamOut.step('channelCount', values, -10_000).channelCount).toBe(1)
    expect(streamOut.step('rate', values, 100)).toBe(values)
  })

  it('records by a click on the sign or on the name, which is of the run and not of the code', () => {
    expect(streamOut.zoneAt({ x: 0, y: 0 }, false)).toBe('button')
    expect(streamOut.cursor('button', none)).toBe('play')
    expect(streamOut.cursor('record', none)).toBe('turn')
    expect(streamOut.click?.('button', values, none)?.recording).toBe(true)
    expect(streamOut.click?.('record', { ...values, recording: true }, none)?.recording).toBe(false)
    expect(streamOut.live).toEqual(['recording'])
    expect(streamOut.unused?.(values)).not.toContain('record')
  })
})
