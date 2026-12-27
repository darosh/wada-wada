import { describe, expect, test } from 'vite-plus/test'
import type { GraphNode } from '@wada-wada/graph'
import { annotateOffers } from '../src/annotate.ts'
import { fits, paramsOf } from '../src/connect.ts'
import { fillGaps } from '../src/ports.ts'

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

describe('wiring', () => {
  test('parameters come from what is known and what the code uses, not for notes', () => {
    expect(paramsOf(node({ params: { gain: {} as never } }), ['frequency'])).toEqual([
      'frequency',
      'gain',
    ])
    expect(
      paramsOf(node({ event: { kind: 'keyboard', pitch: 60, range: 1, thru: true } }), ['x']),
    ).toEqual([])
  })

  test('sound goes to sound or a parameter, notes to instruments, never to itself', () => {
    const a = node({ id: 'a' })
    const b = node({ id: 'b' })
    const keys = node({ id: 'k', event: { kind: 'keyboard', pitch: 60, range: 1, thru: true } })
    const player = node({ id: 'p', event: { kind: 'instrument', name: 'p' } as never })
    expect(fits(a, b, 'param')).toBe(true)
    expect(fits(a, a, 'in')).toBe(false)
    expect(fits(a, player, 'in')).toBe(false)
    expect(fits(keys, player, 'in')).toBe(true)
    expect(fits(keys, b, 'in')).toBe(false)
  })

  test('a tip or an info goes to another tip or info, and nothing else goes into one', () => {
    const tip = node({ id: 't', type: 'Tip', event: { kind: 'tip', text: 'x' } })
    const info = node({ id: 'i', type: 'Info', event: { kind: 'info', text: '' } })
    const gain = node({ id: 'g' })
    expect(fits(tip, node({ ...tip, id: 'u' }), 'in')).toBe(true)
    expect(fits(tip, info, 'in')).toBe(true)
    expect(fits(info, tip, 'in')).toBe(true)
    expect(fits(tip, tip, 'in')).toBe(false)
    expect(fits(tip, gain, 'in')).toBe(true)
    expect(fits(gain, tip, 'in')).toBe(false)
    expect(fits(tip, info, 'param')).toBe(false)
  })

  test('notes go from keyboards, pads, MIDI inputs and sequences to a MIDI output', () => {
    const out = node({ id: 'o', event: { kind: 'midiOut', channel: 1, device: '' } })
    const keys = node({ id: 'k', event: { kind: 'keyboard', pitch: 60, range: 1, thru: true } })
    const input = node({ id: 'i', event: { kind: 'midi', channel: 0, device: '' } })
    const clip = node({ id: 'c', event: { kind: 'clip', name: 'c', autostart: true } })
    expect(fits(keys, out, 'in')).toBe(true)
    expect(fits(input, out, 'in')).toBe(true)
    expect(fits(clip, out, 'in')).toBe(true)
    expect(fits(out, clip, 'in')).toBe(false)
    expect(fits(out, out, 'in')).toBe(false)
    expect(fits(out, keys, 'in')).toBe(false)
    expect(fits(node({ id: 'a' }), out, 'in')).toBe(false)
    const monitor = node({ id: 'm', event: { kind: 'monitor', mode: 'roll' } })
    expect(fits(keys, monitor, 'in')).toBe(true)
    expect(fits(input, monitor, 'in')).toBe(true)
    expect(fits(clip, monitor, 'in')).toBe(true)
    expect(fits(monitor, out, 'in')).toBe(false)
  })

  test('keyboards and pads take notes from keyboards, pads, MIDI inputs and sequences', () => {
    const keys = node({ id: 'k', event: { kind: 'keyboard', pitch: 60, range: 1, thru: true } })
    const pad = node({ id: 'p', event: { kind: 'pad', pitch: 60, thru: true } })
    const input = node({ id: 'i', event: { kind: 'midi', channel: 0, device: '' } })
    const clip = node({ id: 'c', event: { kind: 'clip', name: 'c', autostart: true } })
    expect(fits(input, keys, 'in')).toBe(true)
    expect(fits(pad, keys, 'in')).toBe(true)
    expect(fits(keys, pad, 'in')).toBe(true)
    expect(fits(keys, keys, 'in')).toBe(false)
    expect(fits(clip, keys, 'in')).toBe(true)
    expect(fits(keys, clip, 'in')).toBe(false)
    expect(fits(keys, node({ id: 'a' }), 'in')).toBe(false)
    expect(fits(keys, pad, 'param')).toBe(false)
  })

  test('new ports go in the middle of the widest gap', () => {
    expect(fillGaps([0, Math.PI / 2], 1)[0]).toBeCloseTo((-3 * Math.PI) / 4, 5)
    expect(fillGaps([], 1)).toEqual([Math.PI / 2])
    const two = fillGaps([0], 2)
    expect(Math.abs(two[0]! - two[1]!)).toBeGreaterThan(1)
  })

  test('names of offered inputs take free levels, a step apart, on their own side', () => {
    const centre = { x: 500, y: 300 }
    const offers = [
      { param: 'a', text: 'a', x: 440, y: 300 },
      { param: 'b', text: 'b', x: 440, y: 304 },
    ]
    const out = annotateOffers(offers, centre, 60)
    expect(out.every((o) => o.align === 'left')).toBe(true)
    expect(Math.abs(out[0]!.end.y - out[1]!.end.y)).toBeGreaterThanOrEqual(18)
    const crowded = annotateOffers(offers.slice(0, 1), centre, 60, [
      { ...out[0]!, end: { x: 0, y: 300 }, align: 'left' },
    ])
    expect(Math.abs(crowded[0]!.end.y - 300)).toBeGreaterThanOrEqual(18)
  })
})

describe('notes between plugins', () => {
  const plugin = (id: string, midi: { in: boolean; out: boolean }) =>
    node({ id, type: 'JigNode', wam: true, midi, inputs: 1, outputs: 1 })
  const melody = plugin('m', { in: true, out: true })
  const strings = plugin('s', { in: true, out: false })
  const delay = plugin('d', { in: false, out: false })
  const keys = node({ id: 'k', event: { kind: 'keyboard', pitch: 60, range: 1, thru: true } })
  const monitor = node({ id: 'mon', event: { kind: 'monitor', mode: 'roll' } })
  const player = node({ id: 'p', event: { kind: 'instrument', name: 'p' } as never })
  const NOTES = { from: 'out:note', to: 'in:note' }

  test('from the port for notes of one plugin to the port for notes of another', () => {
    expect(fits(melody, strings, 'in', NOTES)).toBe(true)
    // one that sends nothing has no such port to start from, and one that takes nothing none to end at
    expect(fits(strings, melody, 'in', NOTES)).toBe(false)
    expect(fits(melody, delay, 'in', NOTES)).toBe(false)
    // not onto the port for sound, nor onto a parameter
    expect(fits(melody, strings, 'in', { from: 'out:note', to: 'in:0' })).toBe(false)
    expect(fits(melody, strings, 'param', { from: 'out:note' })).toBe(false)
    // dropped on the plugin itself: its port for notes
    expect(fits(melody, strings, 'in', { from: 'out:note' })).toBe(true)
  })

  test('sound is not notes: the output for sound does not go to a port for notes, nor the other way', () => {
    expect(fits(melody, strings, 'in', { from: 'out:0', to: 'in:0' })).toBe(true)
    expect(fits(melody, strings, 'in', { from: 'out:0', to: 'in:note' })).toBe(false)
    expect(fits(melody, monitor, 'in', { from: 'out:0' })).toBe(false)
  })

  test('notes of a plugin go to what shows or plays them, and what sends notes goes to a plugin that takes them', () => {
    expect(fits(melody, monitor, 'in', { from: 'out:note' })).toBe(true)
    expect(fits(melody, player, 'in', { from: 'out:note' })).toBe(true)
    expect(fits(keys, strings, 'in', { to: 'in:note' })).toBe(true)
    // dropped on the plugin, with no port
    expect(fits(keys, strings, 'in')).toBe(true)
    expect(fits(keys, delay, 'in')).toBe(false)
    // a monitor sends nothing
    expect(fits(monitor, strings, 'in', { to: 'in:note' })).toBe(false)
  })
})

describe('the clock', () => {
  const song = node({
    id: 'transport:song',
    type: 'Transport',
    event: { kind: 'transport', name: 'song' },
  })
  const clipNode = node({ id: 'clip:lead', type: 'Clip' })
  const jig = node({ id: 'beat', type: 'JigNode' })
  const gain = node({ id: 'gain' })

  test('it goes from a transport to a sequence or a plugin, and to nothing else', () => {
    expect(fits(song, clipNode, 'in', { from: 'out:clock', to: 'in:clock' })).toBe(true)
    expect(fits(song, jig, 'in', { from: 'out:clock' })).toBe(true)
    expect(fits(song, jig, 'in')).toBe(true)
    expect(fits(song, gain, 'in', { from: 'out:clock' })).toBe(false)
    expect(fits(song, jig, 'param', { from: 'out:clock' })).toBe(false)
    // no sound or notes from a transport, and no clock into another port
    expect(fits(song, jig, 'in', { from: 'out:clock', to: 'in:note' })).toBe(false)
    expect(fits(gain, jig, 'in', { to: 'in:clock' })).toBe(false)
    expect(fits(clipNode, jig, 'in', { from: 'out:clock' })).toBe(false)
    expect(fits(song, song, 'in', { from: 'out:clock' })).toBe(false)
    // a transport can start with another
    const other = node({
      id: 'transport:other',
      type: 'Transport',
      event: { kind: 'transport', name: 'other' },
    })
    expect(fits(song, other, 'in', { from: 'out:clock', to: 'in:clock' })).toBe(true)
  })
})
