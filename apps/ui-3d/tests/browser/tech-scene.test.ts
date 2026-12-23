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

test('the row grid is drawn behind the boxes when asked, and goes with a hidden floor', async () => {
  const scene = await make()
  scene.build(chain, new Map())
  const shown = () => scene.grids.filter((g) => g.visible).length
  // every line, every 5th and every 25th, for a floor
  expect(scene.grids).toHaveLength(3)
  expect(shown()).toBe(0)
  scene.setGrid(true)
  expect(shown()).toBe(1)
  scene.setHidden(new Set([0]))
  expect(shown()).toBe(0)
  scene.setHidden(new Set())
  // rows too small on screen: fewer lines, and still one grid at most
  const before = scene.grids.findIndex((g) => g.visible)
  scene.setGridScale(1)
  expect(shown()).toBe(1)
  expect(scene.grids.findIndex((g) => g.visible)).toBeGreaterThan(before)
  scene.setGridScale(40)
  expect(scene.grids.findIndex((g) => g.visible)).toBe(before)
  scene.destroy()
})

/** A camera that is nearer the higher the plane. */
const nearerUp = ([x, y, z]: [number, number, number]) => ({ x: x * (10 + z), y: y * (10 + z) })

test('the size of a row is measured on the plane that is asked, not the first box', async () => {
  const scene = await make()
  scene.build(chain, new Map())
  expect(scene.pixelsPerRow(nearerUp, 0)).toBeLessThan(scene.pixelsPerRow(nearerUp, 5)!)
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
