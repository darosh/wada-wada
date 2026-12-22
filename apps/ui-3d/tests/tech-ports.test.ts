import { expect, test } from 'vite-plus/test'
import { edgesIn } from '../src/ports.ts'
import { techPortsOf } from '../src/tech/ports.ts'
import { headerY, rowY, sizeOf } from '../src/tech/size.ts'
import { edge, node } from './graph.ts'

const osc = node('o', 'OscillatorNode', 0, 1)
const gain = node('g', 'GainNode', 1, 1)
const graphOf = (edges = [edge('o', 'g', 'gain')]) => ({ nodes: [osc, gain], edges })

test('a connected param has its port on the left at the middle of its row', () => {
  const g = graphOf([edge('o', 'g', 'gain')])
  const size = sizeOf({ ...gain, params: { gain: { calls: {}, sources: [] } } })
  const ports = techPortsOf(gain, size, edgesIn(g))
  const port = ports.find((p) => p.id === 'param:gain')!
  expect(port).toMatchObject({ side: 'left', x: 0, connected: true })
  expect(port.y).toBe(rowY(size.rows.indexOf('gain')))
})

test('only ports with a link are listed, all of them while connecting', () => {
  const g = graphOf([edge('o', 'g')])
  const size = sizeOf(gain)
  expect(techPortsOf(gain, size, edgesIn(g)).map((p) => p.id)).toEqual(['in:0'])
  const all = techPortsOf(gain, size, edgesIn(g), true).map((p) => p.id)
  expect(all).toEqual(expect.arrayContaining(['in:0', 'out:0', 'param:gain']))
})

test('sound goes in on the left and out on the right of the header, more along the top and bottom', () => {
  const size = sizeOf(node('m', 'ChannelMergerNode', 3, 2))
  const ports = techPortsOf(
    node('m', 'ChannelMergerNode', 3, 2),
    size,
    edgesIn({ nodes: [], edges: [] }),
    true,
  )
  const by = (id: string) => ports.find((p) => p.id === id)!
  expect(by('in:0')).toMatchObject({ side: 'left', y: headerY })
  expect(by('out:0')).toMatchObject({ side: 'right', x: size.width })
  expect(by('in:1').side).toBe('top')
  expect(by('out:1')).toMatchObject({ side: 'bottom', y: size.height })
})

test('a node that nothing is linked to shows its outputs when asked, and no more', () => {
  const g = graphOf([])
  const ids = techPortsOf(osc, sizeOf(osc), edgesIn(g), false, undefined, true).map((p) => p.id)
  expect(ids).toEqual(['out:0'])
  expect(techPortsOf(osc, sizeOf(osc), edgesIn(g)).map((p) => p.id)).toEqual([])
})

test('a tip has an output to connect from, though it has no audio outputs', () => {
  const tip = { ...node('t', 'Tip', 0, 0), event: { kind: 'tip' } } as ReturnType<typeof node>
  const ports = techPortsOf(tip, sizeOf(tip), edgesIn({ nodes: [tip], edges: [] }), true)
  expect(ports.map((p) => p.id)).toContain('out:0')
})

test('the cable of a tip has small ports at both ends, and they are not notes', () => {
  const tip = { ...node('t', 'Tip', 0, 0), event: { kind: 'tip' } } as ReturnType<typeof node>
  const out = techPortsOf(tip, sizeOf(tip), edgesIn({ nodes: [tip], edges: [] }), true).find(
    (p) => p.id === 'out:0',
  )!
  expect(out).toMatchObject({ tip: 'from', note: false })
  const target = techPortsOf(gain, sizeOf(gain), edgesIn({ nodes: [gain], edges: [] }), true)
  expect(target.every((p) => !p.tip)).toBe(true)
})
