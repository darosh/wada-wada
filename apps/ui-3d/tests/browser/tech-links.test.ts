import { autoDetectRenderer } from 'pixi.js'
import { expect, test } from 'vite-plus/test'
import { TECH } from '../../src/config.ts'
import { themeOf } from '../../src/theme.ts'
import { TechScene } from '../../src/tech/scene.ts'
import { edge, node } from '../graph.ts'

const make = async () =>
  new TechScene(await autoDetectRenderer({ width: 64, height: 64 }), themeOf('neon'))

const graph = {
  nodes: [
    node('osc', 'OscillatorNode', 0, 1),
    node('g'),
    node('out', 'AudioDestinationNode', 1, 0),
  ],
  edges: [edge('osc', 'g'), edge('osc', 'g', 'gain'), edge('g', 'out')],
}

test('a link is a straight path from port to port', async () => {
  const scene = await make()
  scene.build(graph, new Map())
  const paths = new Map(scene.paths())
  expect(paths.size).toBe(3)
  for (const points of paths.values()) expect(points).toHaveLength(2)
  const modulation = paths.get('osc>g.gain')!
  // a little in front of the boxes, so the same place in x and y
  expect(modulation[0]!.slice(0, 2)).toEqual(scene.portAt('osc', 'out:0')!.slice(0, 2))
  expect(modulation[1]!.slice(0, 2)).toEqual(scene.portAt('g', 'param:gain')!.slice(0, 2))
  scene.destroy()
})

test('a param port is on the left edge of its box, on the row of the param', async () => {
  const scene = await make()
  scene.build(graph, new Map())
  const [x, y] = scene.portAt('g', 'param:gain')!
  const centre = scene.centers.get('g')!
  // the box is wider than a row on each side: the port is left of the middle, at the edge
  expect(x).toBeLessThan(centre.x)
  expect(centre.y - y).toBeLessThanOrEqual(TECH.row * 5)
  scene.destroy()
})

test('only connected ports are seen, all of them while connecting', async () => {
  const scene = await make()
  scene.build(graph, new Map())
  expect(
    scene
      .portsOf('g')
      .map((p) => p.id)
      .toSorted(),
  ).toEqual(['in:0', 'out:0', 'param:gain'])
  expect(
    scene
      .portsOf('osc')
      .map((p) => p.id)
      .toSorted(),
  ).toEqual(['out:0'])
  scene.setConnecting(true)
  expect(scene.portsOf('osc').map((p) => p.id)).toEqual(
    expect.arrayContaining(['out:0', 'param:frequency', 'param:detune']),
  )
  scene.setConnecting(false)
  expect(scene.portsOf('osc')).toHaveLength(1)
  expect(scene.portAt('nowhere', 'out:0')).toBeUndefined()
  scene.destroy()
})
