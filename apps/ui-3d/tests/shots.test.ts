import type { NodeLive } from '@wada-wada/graph'
import { describe, expect, it } from 'vite-plus/test'
import { ActivityReader } from '../src/activity.ts'
import { seeded } from '../src/autopilot-math.ts'
import { AUTOPILOT, CAMERA, GRID } from '../src/config.ts'
import { dollyFor, lensFor } from '../src/camera-math.ts'
import { TILT } from '../src/config.ts'
import { floorReach, pickShot, type Pose, type ShotKind, type Spot } from '../src/shots.ts'

const live = (peak: number, value = 0.5, min = 0, max = 1): NodeLive => ({
  created: 1,
  started: 0,
  ended: 0,
  params: { frequency: { value, default: 0.5, min, max } },
  settings: {},
  signal: { peak, value: 0 },
})

describe('ActivityReader', () => {
  it('hears a peak, and lets it fall', () => {
    const reader = new ActivityReader()
    reader.update({ a: live(1) }, 16)
    expect(reader.read('a').peak).toBeGreaterThan(0.9)
    for (let i = 0; i < 200; i++) reader.update({ a: live(0) }, 16)
    expect(reader.read('a').peak).toBeLessThan(0.05)
  })

  it('sees a value move, and the change dies away', () => {
    const reader = new ActivityReader()
    reader.update({ a: live(0, 0.5) }, 16)
    expect(reader.read('a').change).toBe(0)
    reader.update({ a: live(0, 0.6) }, 16)
    expect(reader.read('a').change).toBeGreaterThan(0.5)
    for (let i = 0; i < 190; i++) reader.update({ a: live(0, 0.6) }, 16)
    expect(reader.read('a').change).toBeLessThan(0.05)
  })

  it('tells low and high from the ends of the range', () => {
    const reader = new ActivityReader()
    reader.update({ lo: live(0, 0), mid: live(0, 0.5), hi: live(0, 1) }, 16)
    expect(reader.read('lo')).toMatchObject({ low: 1, high: 0 })
    expect(reader.read('mid')).toMatchObject({ low: 0, high: 0 })
    expect(reader.read('hi')).toMatchObject({ low: 0, high: 1 })
  })

  it('knows nothing of a node that is not there', () => {
    expect(new ActivityReader().read('x')).toEqual({ peak: 0, change: 0, low: 0, high: 0 })
  })
})

const frame: Pose = { x: 10, y: 0, z: 0, reach: 40, tilt: 0, yaw: 0 }
const spot = (id: string, x: number, y: number, over: Partial<Spot> = {}): Spot => ({
  id,
  x,
  y,
  z: 0,
  floor: 0,
  generator: false,
  constant: false,
  peak: 0,
  change: 0,
  low: 0,
  high: 0,
  ...over,
})
const patch: Spot[] = [
  spot('osc', 0, 0, { generator: true, peak: 0.9 }),
  spot('filter', 8, 2, { peak: 0.6, change: 0.8 }),
  spot('gain', 16, -3, { peak: 0.4, low: 1 }),
  spot('delay', 24, 4, { peak: 0.5, high: 1 }),
  spot('out', 32, 0, { peak: 0.3 }),
]
const slope = Math.tan((CAMERA.fov * Math.PI) / 360)

describe('pickShot', () => {
  it('shows everything when there is nothing to show', () => {
    const shot = pickShot([], frame, undefined, seeded(1))
    expect(shot.kind).toBe('overview')
    expect(shot.to.x).toBe(frame.x)
    expect(shot.to.reach).toBeGreaterThanOrEqual(frame.reach)
  })

  it('never goes closer than the camera may, whatever the patch', () => {
    const random = seeded(3)
    for (const spots of [[spot('one', 5, 5, { peak: 1, generator: true })], patch, []]) {
      for (let i = 0; i < 100; i++) {
        const { to, path } = pickShot(spots, frame, undefined, random)
        for (const pose of [to, ...(path ?? [])]) {
          expect(Object.values(pose).every(Number.isFinite)).toBe(true)
          expect(pose.reach).toBeGreaterThanOrEqual(CAMERA.minDistance)
        }
      }
    }
  })

  it('uses every kind that the patch allows, and not one that it does not', () => {
    const random = seeded(5)
    const kinds = new Set<ShotKind>()
    let last: ShotKind | undefined
    for (let i = 0; i < 500; i++) kinds.add((last = pickShot(patch, frame, last, random).kind))
    expect([...kinds].toSorted()).toEqual(['cluster', 'detail', 'flyover', 'generator', 'overview'])
    const one = new Set<ShotKind>()
    for (let i = 0; i < 300; i++)
      one.add(pickShot([spot('a', 1, 1, { peak: 0.5 })], frame, undefined, random).kind)
    expect(one.has('flyover')).toBe(false)
    expect(one.has('cluster')).toBe(false)
    expect(one.has('generator')).toBe(false)
  })

  it('does not often take the same kind twice in a row', () => {
    const random = seeded(9)
    let last: ShotKind | undefined
    let again = 0
    for (let i = 0; i < 1000; i++) {
      const { kind } = pickShot(patch, frame, last, random)
      if (kind === last) again++
      last = kind
    }
    expect(again / 1000).toBeLessThan(0.15)
  })

  it('keeps calm when nothing sounds', () => {
    const quiet = patch.map((s) => ({ ...s, peak: 0, change: 0, low: 0, high: 0 }))
    const random = seeded(2)
    const kinds = new Map<ShotKind, number>()
    for (let i = 0; i < 400; i++) {
      const { kind } = pickShot(quiet, frame, undefined, random)
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1)
    }
    expect(kinds.get('overview')!).toBeGreaterThan(kinds.get('flyover')!)
    expect(kinds.has('generator')).toBe(false)
    expect(kinds.has('cluster')).toBe(false)
  })

  it('frames all of a cluster', () => {
    const random = seeded(11)
    let seen = 0
    for (let i = 0; i < 400; i++) {
      const shot = pickShot(patch, frame, undefined, random)
      if (shot.kind !== 'cluster') continue
      seen++
      const wide = shot.to.reach * slope
      for (const id of shot.members!) {
        const s = patch.find((p) => p.id === id)!
        expect(Math.abs(s.y - shot.to.y)).toBeLessThanOrEqual(wide)
        expect(Math.abs(s.x - shot.to.x)).toBeLessThanOrEqual(wide * (4 / 3))
      }
    }
    expect(seen).toBeGreaterThan(10)
  })

  it('flies over three or more nodes, low and tilted', () => {
    const random = seeded(13)
    const [low, high] = AUTOPILOT.moves.flyover.tilt
    let seen = 0
    for (let i = 0; i < 400; i++) {
      const shot = pickShot(patch, frame, undefined, random)
      if (shot.kind !== 'flyover') continue
      seen++
      expect(shot.path!.length).toBeGreaterThanOrEqual(3)
      expect(shot.path!.at(-1)).toEqual(shot.to)
      for (const pose of shot.path!) {
        expect(pose.tilt).toBeGreaterThanOrEqual(low)
        expect(pose.tilt).toBeLessThanOrEqual(high)
      }
    }
    expect(seen).toBeGreaterThan(10)
  })

  it('is the same for the same seed', () => {
    const [a, b] = [seeded(4), seeded(4)]
    for (let i = 0; i < 20; i++)
      expect(pickShot(patch, frame, undefined, a)).toEqual(pickShot(patch, frame, undefined, b))
  })
})

describe('how close the camera may come', () => {
  const pitch = GRID.cell * Math.sqrt(3)
  /** The cells that fit the height of the screen on the plane at the height `at`, looking at the plane at `z`. */
  const cellsAt = (pose: Pose, at: number) => {
    const lens = lensFor(pose.tilt, {
      flat: CAMERA.topFov,
      full: CAMERA.fov,
      until: TILT.steps[1]!,
    })
    const away = pose.reach * dollyFor(lens, CAMERA.fov)
    const above = away * Math.cos((pose.tilt * Math.PI) / 180)
    // from the camera along the way it looks: the part of it that is down to the plane
    const share = (above - (at - pose.z)) / above
    return (2 * away * share * Math.tan((lens * Math.PI) / 360)) / pitch
  }

  it('has at least the least cells on screen, on a floor, for any shot', () => {
    const random = seeded(21)
    for (let i = 0; i < 300; i++) {
      const { to, path } = pickShot(patch, frame, undefined, random)
      for (const pose of [to, ...(path ?? [])]) {
        if (pose === frame || pose.reach >= frame.reach) continue
        expect(cellsAt(pose, pose.z)).toBeGreaterThanOrEqual(AUTOPILOT.minCells - 1e-6)
      }
    }
  })

  it('counts the floor nearest to the camera when floors are above what it looks at', () => {
    const floors = [
      spot('low', 0, 0, { peak: 1, generator: true }),
      spot('up', 4, 0, { z: 3, floor: 1, peak: 0.2 }),
    ]
    const random = seeded(8)
    let seen = 0
    for (let i = 0; i < 300; i++) {
      const { to } = pickShot(floors, frame, undefined, random)
      if (to === undefined || to.z !== 0 || to.reach >= frame.reach) continue
      seen++
      expect(cellsAt(to, 3)).toBeGreaterThanOrEqual(AUTOPILOT.minCells - 1e-6)
    }
    expect(seen).toBeGreaterThan(10)
  })

  it('floorReach is the plain limit with no floor above, and more with one', () => {
    const plain = floorReach(0, 0, [0])
    const slope = Math.tan((CAMERA.fov * Math.PI) / 360)
    expect(plain).toBeCloseTo((AUTOPILOT.minCells * pitch) / (2 * slope), 6)
    expect(floorReach(0, 60, [0, 3])).toBeGreaterThan(floorReach(0, 60, [0]))
    expect(floorReach(0, 60, [0, 6])).toBeGreaterThan(floorReach(0, 60, [0, 3]))
    // a floor below changes nothing
    expect(floorReach(0, 60, [-3, 0])).toBe(floorReach(0, 60, [0]))
  })
})

describe('constant sources', () => {
  it('are filmed far less than the nodes that do something', () => {
    const spots = [
      spot('plain', 0, 0, { peak: 0.5, change: 0.5 }),
      spot('const', 10, 0, { peak: 0.5, change: 0.5, constant: true }),
    ]
    const random = seeded(7)
    const counts = { plain: 0, const: 0 }
    for (let i = 0; i < 4000; i++) {
      const shot = pickShot(spots, frame, undefined, random)
      if (shot.kind === 'detail' && shot.focus) counts[shot.focus as 'plain' | 'const']++
    }
    expect(counts.const).toBeGreaterThan(0)
    expect(counts.plain / counts.const).toBeGreaterThan(6)
    expect(counts.plain / counts.const).toBeLessThan(16)
  })
})
