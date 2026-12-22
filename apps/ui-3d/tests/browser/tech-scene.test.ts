import { autoDetectRenderer } from 'pixi.js'
import { expect, test } from 'vite-plus/test'
import { TECH } from '../../src/config.ts'
import { themeOf } from '../../src/theme.ts'
import { TechScene } from '../../src/tech/scene.ts'
import { graph } from '../graph.ts'

const make = async () =>
  new TechScene(await autoDetectRenderer({ width: 64, height: 64 }), themeOf('neon'))
const chain = graph(
  ['out', 'a', 'b'],
  [
    ['a', 'b'],
    ['b', 'out'],
  ],
)

test('every node gets a centre, floors lift them', async () => {
  const scene = await make()
  scene.build(chain, new Map(), new Map([['a', 1]]))
  expect([...scene.centers.keys()].toSorted()).toEqual(['a', 'b', 'out'])
  expect(scene.floorOf('a')).toBe(1)
  expect(scene.centers.get('a')!.z).toBe(scene.zOf(1))
  expect(scene.centers.get('b')!.z).toBe(0)
  scene.destroy()
})

test('release lets go of all of it, and a build after it is the same', async () => {
  const scene = await make()
  scene.build(chain, new Map())
  const before = structuredClone([...scene.centers])
  scene.release()
  expect(scene.centers.size).toBe(0)
  expect(scene.root.children.length).toBe(0)
  scene.build(chain, new Map())
  expect([...scene.centers]).toEqual(before)
  scene.destroy()
})

test('a node with no params is a box of its header', async () => {
  const scene = await make()
  scene.build(graph(['solo'], []), new Map())
  expect(scene.centers.has('solo')).toBe(true)
  scene.destroy()
})

test('a value does not move a box', async () => {
  const scene = await make()
  scene.build(chain, new Map())
  const before = structuredClone([...scene.centers])
  scene.live({ a: { params: { gain: { value: 0.123456, default: 1 } } } } as never, true)
  expect([...scene.centers]).toEqual(before)
  scene.destroy()
})

test('picking finds the node and destroy leaves nothing', async () => {
  const scene = await make()
  scene.build(chain, new Map())
  expect(scene.root.children.length).toBeGreaterThanOrEqual(3)
  expect(scene.idOf(undefined)).toBeUndefined()
  expect(TECH.row).toBeGreaterThan(0)
  scene.destroy()
  expect(scene.root.children.length).toBe(0)
})
