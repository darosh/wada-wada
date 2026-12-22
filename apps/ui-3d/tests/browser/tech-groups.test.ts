import { autoDetectRenderer } from 'pixi.js'
import { expect, test } from 'vite-plus/test'
import { themeOf } from '../../src/theme.ts'
import { TechScene } from '../../src/tech/scene.ts'
import { edge, node } from '../graph.ts'

const make = async () =>
  new TechScene(await autoDetectRenderer({ width: 64, height: 64 }), themeOf('neon'))

const step = [{ name: 'synth', type: 'Synth' }]
const grouped = {
  nodes: [
    { ...node('a', 'OscillatorNode', 0, 1), group: step },
    { ...node('b'), group: step },
    node('out', 'AudioDestinationNode', 1, 0),
  ],
  edges: [edge('a', 'b'), edge('b', 'out')],
}

test('the nodes of a group have an outline, and it lights with one of them', async () => {
  const scene = await make()
  scene.build(
    { ...grouped, nodes: grouped.nodes.map((n) => ({ ...n, group: undefined })) },
    new Map(),
  )
  expect(scene.outlines).toHaveLength(0)
  scene.build(grouped, new Map())
  expect(scene.outlines).toHaveLength(1)
  const outline = scene.outlines[0] as unknown as { material: { baseColor: unknown } }
  const dim = JSON.stringify(outline.material.baseColor)
  scene.hover({ node: 'a' })
  expect(JSON.stringify(outline.material.baseColor)).not.toBe(dim)
  scene.hover({})
  expect(JSON.stringify(outline.material.baseColor)).toBe(dim)
  scene.destroy()
})

test('a floor that is not seen takes the outline with it', async () => {
  const scene = await make()
  scene.build(grouped, new Map())
  const outline = scene.outlines[0]!
  scene.setHidden(new Set([0]))
  expect(outline.visible).toBe(false)
  scene.setHidden(new Set())
  expect(outline.visible).toBe(true)
  scene.destroy()
})

test('a node made of others is one box, and its members are boxes only when they are in the graph', async () => {
  const scene = await make()
  const composite = { ...node('lfo', 'GainNode'), members: ['osc'] }
  scene.build(
    { nodes: [composite, node('out', 'AudioDestinationNode', 1, 0)], edges: [edge('lfo', 'out')] },
    new Map(),
  )
  expect([...scene.centers.keys()].toSorted()).toEqual(['lfo', 'out'])
  scene.build(
    {
      nodes: [
        composite,
        { ...node('osc', 'OscillatorNode', 0, 1), within: 'lfo' },
        node('out', 'AudioDestinationNode', 1, 0),
      ],
      edges: [edge('osc', 'lfo'), edge('lfo', 'out')],
    },
    new Map(),
  )
  expect([...scene.centers.keys()].toSorted()).toEqual(['lfo', 'osc', 'out'])
  scene.destroy()
})
